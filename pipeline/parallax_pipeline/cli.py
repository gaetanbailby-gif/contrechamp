"""Interface en ligne de commande.

    python -m parallax_pipeline run              # toutes les étapes
    python -m parallax_pipeline run --manual-only  # sans aucune clé d'API
    python -m parallax_pipeline discover | transcripts | segment | match | audit | build
"""

from __future__ import annotations

import argparse
import logging
import sys
from datetime import date, timedelta
from pathlib import Path

import httpx

from . import __version__
from .audit import run_audit
from .build import build_content, schema_errors, write_content
from .config import PIPELINE_DIR, REPO_ROOT, Config, ConfigError, Paths, load_config
from .discover.youtube import YouTubeClient, discover, youtube_api_key
from .llm import BudgetExceeded, ClaudeClient, LLMUnavailable, UsageLog
from .match import run_match
from .models import Cue, WorkState, load_state, save_state
from .report import render_report
from .segment import run_segmentation
from .transcripts import TranscriptFetcher
from .util import DiskCache, read_json, write_json

log = logging.getLogger("parallax")

STEPS = ["discover", "transcripts", "segment", "match", "audit", "build"]

#: Codes de sortie (le workflow ne publie rien si le code est non nul).
EXIT_CONFIG = 2
EXIT_LLM_UNAVAILABLE = 3
EXIT_DISCOVERY_INCOMPLETE = 4
EXIT_UNAUDITED = 5
EXIT_BUDGET = 6
EXIT_DEGRADED = 7


class DiscoveryIncomplete(Exception):
    """Quota YouTube insuffisant : découverte partielle, à ne pas publier."""


class Context:
    def __init__(self, args: argparse.Namespace):
        self.args = args
        root = Path(args.root).resolve() if args.root else REPO_ROOT
        paths = Paths(
            root=root,
            config_dir=Path(args.config_dir).resolve() if args.config_dir else PIPELINE_DIR / "config",
            cache_dir=Path(args.cache_dir).resolve() if args.cache_dir else PIPELINE_DIR / ".cache",
            out_dir=Path(args.out_dir).resolve() if args.out_dir else PIPELINE_DIR / "out",
        )
        self.cfg: Config = load_config(paths)
        self.paths = self.cfg.paths
        self.dry_run: bool = args.dry_run
        self.candidates: list[str] | None = (
            [c.strip() for c in args.candidates.split(",") if c.strip()] if args.candidates else None
        )
        if self.candidates:
            unknown = set(self.candidates) - set(self.cfg.candidate_by_id)
            if unknown:
                raise ConfigError(f"Candidats inconnus : {', '.join(sorted(unknown))}")
        self.since: date = (
            date.fromisoformat(args.since) if args.since
            else date.today() - timedelta(days=self.cfg.settings.lookback_days)
        )
        #: Graine des rotations équitables (discover, segment, fill) : change à chaque fenêtre.
        self.seed: str = self.since.isoformat()
        self.usage = UsageLog()
        self.state: WorkState = load_state(self.paths.work_dir)
        self._llm: ClaudeClient | None = None

    # -- ressources ------------------------------------------------------------
    def cache(self, ns: str) -> DiskCache:
        return DiskCache(self.paths.cache_dir, ns)

    def llm(self) -> ClaudeClient:
        if self._llm is None:
            self._llm = ClaudeClient(self.cfg.settings, self.cache("claude"), self.usage, dry_run=self.dry_run)
        return self._llm

    def transcripts(self) -> dict[str, list[Cue]]:
        reader = TranscriptFetcher(self.cache("transcripts"), self.cfg.settings.languages, dry_run=True,
                                   retry_hours=self.cfg.settings.transcript_retry_hours)
        out: dict[str, list[Cue]] = {}
        for v in self.state.videos:
            cues, _ = reader.get(v.id)
            if cues:
                out[v.id] = cues
        return out

    def previous(self) -> dict | None:
        if self.args.fresh:
            return None
        path = Path(self.args.previous).resolve() if self.args.previous else self.paths.public_content
        return read_json(path, default=None)

    def save(self) -> None:
        save_state(self.paths.work_dir, self.state)


# ---------------------------------------------------------------------------
# Étapes
# ---------------------------------------------------------------------------


def step_discover(ctx: Context) -> None:
    key = youtube_api_key()
    if not key and not ctx.dry_run:
        raise ConfigError("YOUTUBE_API_KEY absent : impossible de découvrir les vidéos (voir --manual-only).")
    client = YouTubeClient(api_key=key, cache=ctx.cache("youtube"), dry_run=ctx.dry_run)
    res = discover(ctx.cfg, client, ctx.since, ctx.candidates, seed=ctx.seed)
    ctx.state.runSeed = ctx.seed
    ctx.state.discoveryOrder = res.order
    ctx.state.discoveryDegraded = res.degraded
    warnings = list(res.warnings)
    if ctx.cfg.candidates_file.demoted_aliases:
        warnings.append(
            "Variantes de nom non utilisées pour attribuer une vidéo (ambiguës) : "
            + " ; ".join(ctx.cfg.candidates_file.demoted_aliases) + "."
        )
    if res.degraded and not ctx.args.allow_partial_discovery:
        ctx.state.warnings = warnings
        ctx.state.youtubeQuotaUsed = res.quota_used
        ctx.save()
        raise DiscoveryIncomplete(warnings[-1] if warnings else "Découverte incomplète.")
    if ctx.candidates:  # on remplace seulement les vidéos des candidats demandés
        keep = [v for v in ctx.state.videos if not set(v.candidateIds) & set(ctx.candidates)]
        ctx.state.videos = sorted(keep + res.videos, key=lambda v: v.id)
    else:
        ctx.state.videos = res.videos
    ctx.state.youtubeQuotaUsed = res.quota_used
    ctx.state.warnings = warnings
    log.info("Découverte : %d vidéo(s), %d unité(s) de quota.", len(res.videos), res.quota_used)


def step_transcripts(ctx: Context) -> None:
    st = ctx.cfg.settings
    fetcher = TranscriptFetcher(ctx.cache("transcripts"), st.languages, dry_run=ctx.dry_run,
                                retry_hours=st.transcript_retry_hours,
                                delay_seconds=st.transcript_delay_seconds,
                                max_consecutive_blocks=st.transcript_max_consecutive_blocks)
    for v in ctx.state.videos:
        if ctx.candidates and not set(v.candidateIds) & set(ctx.candidates):
            continue
        _, status = fetcher.get(v.id)
        ctx.state.transcriptStatus[v.id] = status
    if fetcher.blocked:
        ctx.state.warnings.append(
            f"{fetcher.blocked} transcription(s) bloquée(s) par YouTube (IP de cloud ?). Lancer l'étape "
            "« transcripts » en local ou définir PARALLAX_TRANSCRIPT_PROXY, puis relancer."
        )
    if fetcher.halted:
        ctx.state.warnings.append(
            f"Téléchargements arrêtés après {fetcher.max_consecutive_blocks} blocages consécutifs ; "
            f"{fetcher.skipped} vidéo(s) non tentée(s). Relancer l'étape « transcripts » dans quelques heures "
            "(les transcriptions déjà obtenues restent en cache)."
        )
    if fetcher.errors:
        ctx.state.warnings.append(
            f"{fetcher.errors} transcription(s) en erreur passagère (non mises en cache, nouvel essai au prochain passage)."
        )
    ok = sum(1 for s in ctx.state.transcriptStatus.values() if s in ("api", "yt-dlp", "cache"))
    log.info("Transcriptions disponibles : %d / %d.", ok, len(ctx.state.videos))


def step_segment(ctx: Context) -> None:
    rejected: list[str] = []
    segs = run_segmentation(ctx.cfg, ctx.llm(), ctx.state.videos, ctx.transcripts(), ctx.candidates, rejected,
                            seed=ctx.seed, previous=ctx.previous())
    if ctx.candidates:
        keep = [s for s in ctx.state.segments if s.candidateId not in ctx.candidates]
        ctx.state.segments = keep + segs
    else:
        ctx.state.segments = segs
    write_json(ctx.paths.work_dir / "segments_rejected.json", rejected)
    log.info("Segmentation : %d extrait(s) valides, %d écarté(s).", len(segs), len(rejected))


def step_match(ctx: Context) -> None:
    base = [s for s in ctx.state.segments if s.via == "segment"]
    res = run_match(ctx.cfg, ctx.llm(), base, ctx.state.videos, ctx.transcripts(), ctx.previous(), ctx.candidates,
                    seed=ctx.seed)
    ctx.state.runSeed = ctx.seed
    ctx.state.segments = base + res.new_segments
    ctx.state.topics = res.topics
    ctx.state.audit = []
    ctx.state.audited = False
    ctx.state.auditFailed = []
    write_json(ctx.paths.work_dir / "match_log.json", res.log)
    log.info("Rapprochement : %d question(s), %d parallax(s) ajouté(s).", len(res.topics), len(res.new_segments))


def step_audit(ctx: Context) -> None:
    failed: list[str] = []
    changes = run_audit(ctx.cfg, ctx.llm(), ctx.state.topics, ctx.state.segments, failed)
    ctx.state.audit = changes
    ctx.state.auditFailed = [] if ctx.dry_run else failed
    # « Audité » seulement si CHAQUE texte a reçu une réponse valide.
    ctx.state.audited = not ctx.dry_run and not failed
    if failed and not ctx.dry_run:
        log.error("Audit incomplet : %d texte(s) non relus (voir le rapport).", len(failed))


def _health_problems(ctx: Context) -> list[str]:
    """Signes d'un passage dégradé (API Claude en panne, crédit épuisé…)."""
    u, s = ctx.usage, ctx.cfg.settings
    problems: list[str] = []
    if len(u.errors) > s.max_llm_errors:
        problems.append(f"{len(u.errors)} erreurs d'API Claude (plafond max_llm_errors = {s.max_llm_errors}).")
    available = sum(1 for st in ctx.state.transcriptStatus.values() if st in ("api", "yt-dlp", "cache"))
    if available and u.errors and u.calls == 0 and u.cached_calls == 0:
        problems.append(f"Aucun appel Claude réussi alors que {available} transcription(s) étaient disponibles.")
    return problems


def _content_unchanged(path: Path, content: dict) -> bool:
    """Vrai si ``path`` contient déjà ce contenu (date de génération exceptée)."""
    old = read_json(path, default=None)
    if not isinstance(old, dict):
        return False
    strip = (lambda c: {**c, "meta": {k: v for k, v in (c.get("meta") or {}).items() if k != "generatedAt"}})
    return strip(old) == strip(content)


def step_build(ctx: Context, manual_only: bool = False) -> int:
    http = None if ctx.args.no_oembed or not ctx.cfg.settings.oembed else httpx.Client(timeout=15.0)
    try:
        content, stats = build_content(ctx.cfg, ctx.state, ctx.previous(), manual_only=manual_only, http=http)
    finally:
        if http is not None:
            http.close()
    errors = schema_errors(content, ctx.paths.schema)
    if errors:
        for e in errors[:50]:
            log.error("Schéma : %s", e)
        log.error("Le fichier produit n'est pas conforme au schéma : rien n'a été écrit.")
        return 1
    if ctx.args.out:
        out = Path(ctx.args.out).resolve()
    elif ctx.dry_run:
        out = ctx.paths.out_dir / "content.dry-run.json"
    else:
        out = ctx.paths.public_content

    # Contrôles bloquants : rien n'est publié, mais le rapport explique pourquoi.
    blockers: list[tuple[int, str]] = []
    if stats.errors:
        blockers += [(1, e) for e in stats.errors]
    if not manual_only and not ctx.dry_run:
        if ctx.state.auditFailed and not ctx.args.allow_unaudited:
            blockers.append((EXIT_UNAUDITED,
                             f"Audit de neutralité incomplet ({len(ctx.state.auditFailed)} texte(s) non relus) : "
                             "publication annulée (relancer ; les réponses obtenues sont en cache)."))
        if not ctx.args.allow_degraded:
            blockers += [(EXIT_DEGRADED, f"Passage dégradé : {p} Publication annulée.") for p in _health_problems(ctx)]

    report_path = Path(ctx.args.report).resolve() if ctx.args.report else ctx.paths.report
    mode = "manual-only" if manual_only else ("dry-run" if ctx.dry_run else "complet")
    report = render_report(content, ctx.state, ctx.usage, stats, mode=mode,
                           since=None if manual_only else ctx.since.isoformat(),
                           extra_warnings=[f"BLOQUANT : {m}" for _, m in blockers])
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(report, encoding="utf-8")
    if blockers:
        for _, m in blockers:
            log.error("%s", m)
        log.error("%s n'est pas écrit (voir %s).", out, report_path)
        return blockers[0][0]
    if not content["topics"] and out == ctx.paths.public_content and not ctx.args.allow_empty:
        # Un fichier vide remplacerait le contenu de démonstration dans l'app.
        log.warning("Aucune question produite : %s n'est pas écrit (option --allow-empty pour forcer).", out)
        return 0
    if _content_unchanged(out, content):
        # Seule la date changerait : on ne réécrit pas (pas de commit ni de redéploiement).
        log.info("Contenu inchangé : %s n'est pas réécrit ; rapport : %s", out, report_path)
        return 0
    write_content(content, out)
    log.info("Écrit : %s (%d questions) ; rapport : %s", out, len(content["topics"]), report_path)
    return 0


def _write_abort_report(ctx: Context, title: str, message: str) -> None:
    """Rapport minimal quand le passage s'arrête avant la construction."""
    report_path = Path(ctx.args.report).resolve() if ctx.args.report else ctx.paths.report
    u = ctx.usage
    lines = [
        "# Rapport du pipeline Parallax", "", f"## {title}", "", message, "",
        "Rien n'a été publié lors de ce passage.", "",
        f"- Appels Claude : {u.calls} (+ {u.cached_calls} repris du cache disque) ; "
        f"coût estimé : {u.cost_usd():.2f} $",
    ]
    if ctx.state.discoveryOrder:
        lines.append(f"- Ordre de découverte (rotation, graine {ctx.state.runSeed}) : {', '.join(ctx.state.discoveryOrder)}")
    lines += [f"- {w}" for w in ctx.state.warnings]
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


# ---------------------------------------------------------------------------
# Entrée
# ---------------------------------------------------------------------------


def make_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="parallax_pipeline", description="Pipeline de contenu de Parallax.")
    p.add_argument("--version", action="version", version=__version__)
    sub = p.add_subparsers(dest="command", required=True)
    for name in ["run", *STEPS]:
        sp = sub.add_parser(name)
        sp.add_argument("--dry-run", action="store_true", help="aucun appel Claude ni réseau : caches seulement")
        sp.add_argument("--candidates", help="identifiants séparés par des virgules")
        sp.add_argument("--since", help="début de la fenêtre (YYYY-MM-DD)")
        sp.add_argument("--out", help="chemin du content.json produit (défaut : public/content.json)")
        sp.add_argument("--report", help="chemin du rapport (défaut : pipeline/out/report.md)")
        sp.add_argument("--manual-only", action="store_true", help="uniquement config/manual_clips.yaml, sans clé")
        sp.add_argument("--fresh", action="store_true", help="ignorer le content.json précédent")
        sp.add_argument("--previous", help="content.json précédent (défaut : public/content.json)")
        sp.add_argument("--allow-empty", action="store_true", help="écrire public/content.json même sans question")
        sp.add_argument("--no-oembed", action="store_true", help="ne pas interroger oEmbed (hors ligne)")
        sp.add_argument("--allow-partial-discovery", action="store_true",
                        help="continuer malgré une découverte incomplète (quota YouTube)")
        sp.add_argument("--allow-unaudited", action="store_true",
                        help="publier même si l'audit de neutralité n'a pas relu tous les textes")
        sp.add_argument("--allow-degraded", action="store_true",
                        help="publier malgré de nombreuses erreurs d'API Claude")
        sp.add_argument("--root", help="racine du dépôt (défaut : détectée)")
        sp.add_argument("--config-dir", help="dossier de configuration (défaut : pipeline/config)")
        sp.add_argument("--cache-dir", help="dossier de cache (défaut : pipeline/.cache)")
        sp.add_argument("--out-dir", help="dossier de travail (défaut : pipeline/out)")
        sp.add_argument("-v", "--verbose", action="store_true")
    return p


def main(argv: list[str] | None = None) -> int:
    args = make_parser().parse_args(argv)
    logging.basicConfig(level=logging.DEBUG if args.verbose else logging.INFO,
                        format="%(levelname)s %(name)s: %(message)s")
    for noisy in ("httpx", "httpcore", "anthropic"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    try:
        ctx = Context(args)
        cmd = args.command
        if args.manual_only or (cmd == "build" and args.manual_only):
            if cmd not in ("run", "build"):
                raise ConfigError("--manual-only ne s'applique qu'à « run » et « build ».")
            return step_build(ctx, manual_only=True)
        steps = STEPS if cmd == "run" else [cmd]
        for step in steps:
            log.info("=== Étape : %s ===", step)
            if step == "build":
                return step_build(ctx)
            {"discover": step_discover, "transcripts": step_transcripts, "segment": step_segment,
             "match": step_match, "audit": step_audit}[step](ctx)
            ctx.save()
        return 0
    except ConfigError as exc:
        log.error("%s", exc)
        return EXIT_CONFIG
    except LLMUnavailable as exc:
        log.error("%s", exc)
        return EXIT_LLM_UNAVAILABLE
    except DiscoveryIncomplete as exc:
        log.error("%s", exc)
        _write_abort_report(ctx, "Découverte incomplète (quota YouTube)", str(exc))
        return EXIT_DISCOVERY_INCOMPLETE
    except BudgetExceeded as exc:
        msg = (f"Plafond de dépense Claude atteint ({exc}) : passage interrompu. Les réponses déjà obtenues "
               "sont en cache disque ; la relance reprendra à partir de là. Augmenter max_llm_calls / "
               "max_cost_usd dans settings.yaml si ce volume est attendu (ex. après une modification des consignes).")
        log.error("%s", msg)
        ctx.save()
        _write_abort_report(ctx, "Plafond de dépense atteint", msg)
        return EXIT_BUDGET


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
