"""Rapport d'équilibre et de traçabilité (``pipeline/out/report.md``)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from .build import BuildStats
from .llm import PRICES, UsageLog
from .models import WorkState


@dataclass
class CandidateBalance:
    id: str
    name: str
    status: str
    topics: int
    clips: int
    seconds: float
    verified: int

    @property
    def verified_share(self) -> float:
        return self.verified / self.clips if self.clips else 0.0


def _clip_seconds(c: dict[str, Any]) -> float:
    if isinstance(c.get("durationSec"), (int, float)):
        return float(c["durationSec"])
    if isinstance(c.get("start"), (int, float)) and isinstance(c.get("end"), (int, float)):
        return float(c["end"]) - float(c["start"])
    return 0.0


def compute_balance(content: dict[str, Any]) -> tuple[list[CandidateBalance], list[str]]:
    """Couverture par candidat (ordre alphabétique des noms) + avertissements neutres."""
    rows: dict[str, CandidateBalance] = {
        c["id"]: CandidateBalance(c["id"], c["name"], c["status"], 0, 0, 0.0, 0) for c in content["candidates"]
    }
    topic_count = len(content["topics"])
    for t in content["topics"]:
        for p in t["positions"]:
            r = rows.get(p["candidateId"])
            if r is None:
                continue
            r.topics += 1
            for c in p["clips"]:
                r.clips += 1
                r.seconds += _clip_seconds(c)
                r.verified += 1 if c.get("verified") else 0
    ordered = sorted(rows.values(), key=lambda r: (r.name.lower(), r.id))
    warnings: list[str] = []
    active = [r for r in ordered if r.status != "withdrawn"]
    if topic_count:
        for r in active:
            if r.topics == 0:
                warnings.append(f"{r.name} : aucune question couverte dans les sources analysées.")
            elif r.topics < 0.5 * topic_count:
                warnings.append(
                    f"{r.name} : présent(e) sur {r.topics} question(s) sur {topic_count} (moins de 50 %)."
                )
        covered = [r.topics for r in active if r.topics > 0]
        if covered and max(covered) >= 3 * max(min(covered), 1):
            warnings.append(
                "Écart de couverture important entre candidats (rapport ≥ 3) : compléter les sources "
                "manuelles ou élargir la fenêtre pour les candidats les moins couverts."
            )
    return ordered, warnings


def _fmt_seconds(sec: float) -> str:
    sec = int(round(sec))
    return f"{sec // 60}:{sec % 60:02d}"


def render_report(
    content: dict[str, Any], state: WorkState | None, usage: UsageLog | None, stats: BuildStats,
    *, mode: str, since: str | None = None, extra_warnings: list[str] | None = None,
) -> str:
    rows, balance_warnings = compute_balance(content)
    meta = content["meta"]
    out: list[str] = []
    out.append("# Rapport du pipeline Contrechamp")
    out.append("")
    out.append(f"- Généré le : {meta['generatedAt']}")
    out.append(f"- Mode : {mode}")
    if since:
        out.append(f"- Fenêtre de recherche depuis : {since}")
    out.append(f"- Questions publiées : {len(content['topics'])}")
    n_clips = sum(len(p['clips']) for t in content['topics'] for p in t['positions'])
    out.append(f"- Extraits publiés : {n_clips}")
    if state is not None and mode != "manual-only":
        out.append(f"- Vidéos analysées : {len(state.videos)} ; extraits candidats : {len(state.segments)}")
        if state.youtubeQuotaUsed:
            out.append(f"- Quota YouTube Data API consommé : {state.youtubeQuotaUsed} unités")
        if state.transcriptStatus:
            counts: dict[str, int] = {}
            for st in state.transcriptStatus.values():
                counts[st] = counts.get(st, 0) + 1
            out.append("- Transcriptions : " + ", ".join(f"{k} {v}" for k, v in sorted(counts.items())))
    out.append(f"- Extraits manuels intégrés : {stats.manual_added} ; repris du fichier précédent : {stats.carried_over} ; "
               f"retirés après relecture : {stats.rejected_by_review}")
    out.append("")

    out.append("## Équilibre par candidat")
    out.append("")
    out.append("Ordre alphabétique. Aucune de ces mesures n'influence l'ordre d'affichage dans l'application.")
    out.append("")
    out.append("| Candidat | Statut | Questions couvertes | Extraits | Durée totale | Part vérifiée |")
    out.append("|---|---|---:|---:|---:|---:|")
    for r in rows:
        out.append(f"| {r.name} | {r.status} | {r.topics} | {r.clips} | {_fmt_seconds(r.seconds)} | "
                   f"{round(100 * r.verified_share)} % |")
    out.append("")

    warnings = [*balance_warnings, *stats.warnings, *(extra_warnings or [])]
    if state is not None:
        warnings += state.warnings
    out.append("## Avertissements")
    out.append("")
    out += [f"- {w}" for w in dict.fromkeys(warnings)] or ["- Aucun."]
    if stats.manual_skipped:
        out.append("")
        out.append("### Extraits manuels écartés")
        out.append("")
        out += [f"- {m}" for m in stats.manual_skipped]
    out.append("")

    out.append("## Audit de neutralité")
    out.append("")
    if state is None or not state.audit:
        out.append("Aucune correction appliquée lors de ce passage." if state and state.audited
                   else "Audit non exécuté lors de ce passage.")
    else:
        out.append(f"{len(state.audit)} correction(s) appliquée(s) :")
        out.append("")
        for ch in state.audit:
            out.append(f"- `{ch.itemId}` — {ch.reason}")
            out.append(f"  - avant : {ch.before}")
            out.append(f"  - après : {ch.after}")
    out.append("")

    out.append("## Consommation de l'API Claude")
    out.append("")
    if usage is None or (usage.calls == 0 and usage.cached_calls == 0):
        out.append("Aucun appel lors de ce passage.")
    else:
        out.append(f"- Appels : {usage.calls} (+ {usage.cached_calls} réponse(s) reprise(s) du cache disque)")
        out.append(f"- Jetons : entrée {usage.input_tokens}, sortie {usage.output_tokens}, "
                   f"lecture cache {usage.cache_read_tokens}, écriture cache {usage.cache_write_tokens}")
        out.append(f"- Coût estimé : {usage.cost_usd():.2f} $ (tarifs : entrée {PRICES['input']} $/M, sortie "
                   f"{PRICES['output']} $/M, lecture cache {PRICES['cache_read']} $/M, écriture cache {PRICES['cache_write']} $/M)")
        if usage.by_task:
            out.append("")
            out.append("| Étape | Appels | Entrée | Sortie | Lecture cache |")
            out.append("|---|---:|---:|---:|---:|")
            for task, v in sorted(usage.by_task.items()):
                out.append(f"| {task} | {v['calls']} | {v['input']} | {v['output']} | {v['cache_read']} |")
        if usage.refusals:
            out.append("")
            out.append("Refus du modèle (éléments ignorés) :")
            out += [f"- {r}" for r in usage.refusals]
        if usage.errors:
            out.append("")
            out.append("Erreurs (éléments ignorés) :")
            out += [f"- {e}" for e in usage.errors[:50]]
    out.append("")
    return "\n".join(out)
