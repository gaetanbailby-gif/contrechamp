"""Construction de ``public/content.json`` (schéma ``shared/content.schema.json``)."""

from __future__ import annotations

import json
import logging
import os
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
from jsonschema import Draft202012Validator

from .config import CandidateConfig, Config, ManualClip, Review
from .models import Segment, Video, WorkState
from .segment import overlap_ratio
from .urls import parse_video_url
from .util import dump_json, normalize_text, parse_timestamp, round_sec, slugify, stable_hash

log = logging.getLogger("contrechamp.build")

UNOFFICIAL_NOTICE = (
    "Liste des candidats non officielle jusqu'à la publication par le Conseil constitutionnel."
)
UNVERIFIED_NOTICE = (
    "Les extraits marqués « non vérifié » ont été repérés et résumés automatiquement ; "
    "ils peuvent contenir des erreurs de bornes ou de résumé. La vidéo originale fait foi."
)

METHODOLOGY = """\
## Comment ce contenu est produit

**Sources.** Vidéos publiques uniquement : chaînes YouTube officielles des candidats et une \
liste fixe de chaînes de médias, identique pour tous les candidats (service public, médias \
privés, presse de différentes lignes éditoriales). Les vidéos TikTok, Instagram et Facebook \
sont ajoutées à la main, faute d'outil de recherche public sur ces plateformes.

**Équité de la collecte.** Même période de recherche, même nombre maximal de vidéos et mêmes \
règles pour chaque candidat. Toutes les vidéos publiées par les médias de la liste pendant \
cette période sont parcourues, puis chaque candidat retient celles qui le nomment : la \
profondeur de recherche ne dépend pas de sa notoriété. Le nombre de vues, de mentions \
« j'aime » ou toute autre mesure de popularité n'est jamais collecté ni utilisé.

**Découpage.** Les transcriptions publiques des vidéos sont analysées par un modèle de langue \
(Claude, Anthropic) qui repère les passages où le candidat exprime lui-même une idée précise \
(20 s à 2 min 30). Chaque extrait est accompagné d'un résumé factuel attribué et d'une citation \
vérifiée automatiquement dans la transcription.

**Questions communes.** Les extraits sont regroupés sous des questions formulées de façon \
neutre. Pour chaque question, les transcriptions des autres candidats sont explorées afin de \
trouver leur propre réponse (contrechamp). L'absence d'extrait signifie seulement qu'aucune \
intervention n'a été trouvée dans les sources analysées.

**Contrôle de neutralité.** Un second passage relit toutes les questions, résumés et \
positions pour repérer les termes chargés ou les cadrages déséquilibrés et les reformuler. \
Les corrections sont consignées dans le rapport public du pipeline.

**Vérification humaine.** Les extraits relus par une personne sont marqués comme vérifiés ; \
les autres portent la mention « non vérifié ». En cas de doute, la vidéo originale fait foi.

**Ordre d'affichage.** Le fichier ne contient aucun classement : l'application choisit \
l'ordre des questions et des candidats selon des règles publiques d'équilibre, identiques pour \
tous."""


@dataclass
class BuildStats:
    warnings: list[str] = field(default_factory=list)
    manual_added: int = 0
    manual_skipped: list[str] = field(default_factory=list)
    carried_over: int = 0
    rejected_by_review: int = 0
    #: Erreurs bloquantes (rien n'est publié) : ex. position manuelle non anonyme.
    errors: list[str] = field(default_factory=list)
    #: Positions écartées car leur « stance » n'est pas anonyme (à corriger à la main).
    blocked_stances: list[str] = field(default_factory=list)
    #: Extraits repris du fichier précédent mais remplacés par une nouvelle
    #: segmentation du même passage (chevauchement > 50 %).
    superseded: int = 0


# ---------------------------------------------------------------------------
# Candidats / thèmes
# ---------------------------------------------------------------------------


def _https(url: str | None) -> str | None:
    return url if isinstance(url, str) and url.startswith("https://") else None


def candidate_to_schema(c: CandidateConfig) -> dict[str, Any]:
    out: dict[str, Any] = {"id": c.id, "name": c.name, "party": c.party,
                           "partyShort": c.partyShort, "status": c.status}
    if _https(c.website):
        out["website"] = c.website
    socials = {k: v for k, v in c.socials.model_dump().items() if _https(v)}
    if socials:
        out["socials"] = {k: socials[k] for k in ("youtube", "tiktok", "instagram", "facebook", "x") if k in socials}
    return out


# ---------------------------------------------------------------------------
# Clips automatiques
# ---------------------------------------------------------------------------


def source_type_for(video: Video) -> str:
    if video.origin == "official":
        return "official"
    t = video.title.lower()
    if "débat" in t or "debat" in t:
        return "debate"
    if "meeting" in t or "discours" in t:
        return "speech"
    return "interview"


def clip_from_segment(seg: Segment, video: Video) -> dict[str, Any]:
    clip: dict[str, Any] = {
        "id": seg.id,
        "platform": "youtube",
        "url": f"https://www.youtube.com/watch?v={video.id}",
        "videoId": video.id,
        "start": round_sec(seg.start),
        "end": round_sec(seg.end),
        "durationSec": round_sec(seg.end - seg.start),
        "aspect": "9:16" if video.isShort else "16:9",
        "thumbnail": f"https://i.ytimg.com/vi/{video.id}/hqdefault.jpg",
        "sourceTitle": video.title,
        "sourceName": video.sourceName or video.channelTitle or "YouTube",
        "sourceType": source_type_for(video),
        "publishedAt": video.publishedAt,
        "summary": seg.summary,
        "quote": seg.quote,
        "verified": False,
        "lang": "fr",
    }
    return clip


# ---------------------------------------------------------------------------
# Clips manuels
# ---------------------------------------------------------------------------


def fetch_oembed(url: str, platform: str, http: httpx.Client | None) -> dict[str, Any]:
    """Titre / miniature / auteur via oEmbed (TikTok : sans clé ; Meta : META_OEMBED_TOKEN)."""
    if http is None:
        return {}
    endpoint: str | None = None
    params: dict[str, str] = {"url": url}
    if platform == "tiktok":
        endpoint = "https://www.tiktok.com/oembed"
    elif platform in ("instagram", "facebook"):
        token = os.environ.get("META_OEMBED_TOKEN")
        if not token:
            return {}
        endpoint = ("https://graph.facebook.com/v19.0/instagram_oembed" if platform == "instagram"
                    else "https://graph.facebook.com/v19.0/oembed_video")
        params["access_token"] = token
    elif platform == "youtube":
        endpoint = "https://www.youtube.com/oembed"
        params["format"] = "json"
    if endpoint is None:
        return {}
    try:
        resp = http.get(endpoint, params=params, timeout=15.0)
        if resp.status_code == 200:
            return resp.json()
    except (httpx.HTTPError, json.JSONDecodeError) as exc:
        log.info("oEmbed indisponible pour %s : %s", url, exc)
    return {}


def resolve_tiktok_short(url: str, http: httpx.Client | None) -> str | None:
    """vm.tiktok.com/… -> URL complète (suivi de redirection), si le réseau le permet."""
    if http is None:
        return None
    try:
        resp = http.head(url, follow_redirects=True, timeout=15.0)
        return str(resp.url)
    except httpx.HTTPError:
        return None


def manual_clip_to_schema(mc: ManualClip, http: httpx.Client | None) -> tuple[dict[str, Any] | None, str]:
    """Convertit un extrait manuel. Renvoie (clip, "ok") ou (None, raison)."""
    parsed = parse_video_url(mc.url)
    if parsed and parsed.platform == "tiktok" and not parsed.videoId:
        full = resolve_tiktok_short(mc.url, http)
        parsed = parse_video_url(full) if full else parsed
    if parsed is None:
        if mc.text and mc.url.startswith("https://"):
            platform, url, video_id, aspect = "text", mc.url, None, None
        else:
            return None, f"URL non reconnue : {mc.url}"
    else:
        platform, url, video_id, aspect = parsed.platform, parsed.url, parsed.videoId, parsed.aspect
    if platform in ("youtube", "tiktok", "instagram") and not video_id:
        return None, f"identifiant vidéo introuvable dans l'URL : {mc.url}"
    if not url.startswith("https://"):
        url = "https://" + url.split("://", 1)[-1]

    start = parse_timestamp(mc.start)
    if start is None and parsed is not None and parsed.start is not None:
        start = parsed.start
    end = parse_timestamp(mc.end)
    if end is not None and (end <= 0 or (start is not None and end <= start)):
        return None, f"fin <= début pour {mc.url}"

    meta = fetch_oembed(url, platform, http) if platform in ("tiktok", "instagram", "facebook", "youtube") else {}
    clip_id = mc.id or "-".join(
        x for x in (platform, video_id or stable_hash(url)[:10], str(int(start)) if start else None) if x
    )
    clip: dict[str, Any] = {"id": slugify(clip_id, 80) if not mc.id else mc.id, "platform": platform, "url": url}
    if video_id and platform != "facebook":
        clip["videoId"] = video_id
    if platform == "video":
        clip["mediaUrl"] = url
    if start is not None:
        clip["start"] = round_sec(start)
    if end is not None:
        clip["end"] = round_sec(end)
    if start is not None and end is not None:
        clip["durationSec"] = round_sec(end - start)
    elif end is not None:
        clip["durationSec"] = round_sec(end)
    if mc.aspect or aspect:
        clip["aspect"] = mc.aspect or aspect
    thumb = _https(mc.thumbnail) or _https(meta.get("thumbnail_url"))
    if not thumb and platform == "youtube" and video_id:
        thumb = f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"
    if thumb:
        clip["thumbnail"] = thumb
    source_name = mc.sourceName or meta.get("author_name") or "Compte officiel"
    clip["sourceTitle"] = (mc.sourceTitle or meta.get("title") or f"Vidéo publiée par {source_name}").strip()[:300]
    clip["sourceName"] = source_name
    clip["sourceType"] = mc.sourceType
    clip["publishedAt"] = mc.publishedAt
    clip["summary"] = mc.summary.strip()
    if mc.quote:
        clip["quote"] = mc.quote.strip()
    if mc.text:
        clip["text"] = mc.text.strip()
    clip["verified"] = bool(mc.verified)
    clip["lang"] = mc.lang or "fr"
    return clip, "ok"


# ---------------------------------------------------------------------------
# Relectures
# ---------------------------------------------------------------------------


def apply_review(clip: dict[str, Any], review: Review | None) -> dict[str, Any] | None:
    """Applique une relecture ; None si l'extrait est rejeté."""
    if review is None:
        return clip
    if review.rejected:
        return None
    clip = dict(clip)
    clip["verified"] = bool(review.verified)
    if review.summary:
        clip["summary"] = review.summary.strip()
    if review.quote:
        clip["quote"] = review.quote.strip()
    start = parse_timestamp(review.start)
    end = parse_timestamp(review.end)
    if start is not None:
        clip["start"] = round_sec(start)
    if end is not None:
        clip["end"] = round_sec(end)
    if "start" in clip and "end" in clip:
        if clip["end"] <= clip["start"]:
            return None
        clip["durationSec"] = round_sec(clip["end"] - clip["start"])
    return clip


# ---------------------------------------------------------------------------
# Anonymat des positions (test à l'aveugle)
# ---------------------------------------------------------------------------

_NON_PARTY = {"sans etiquette", "se", "divers", "independant", "independante"}


def _party_parts(party: str) -> list[str]:
    """« Place publique – Parti socialiste » -> deux noms ; « (sans étiquette) » retiré."""
    base = re.sub(r"\([^)]*\)", " ", party)
    parts = re.split(r"\s+[–—-]\s+|/", base)
    return [p.strip(" !?.,;:") for p in parts if p.strip(" !?.,;:")]


class StanceChecker:
    """Repère, dans une « stance », le nom d'un candidat ou d'un parti (TOUS les
    candidats, pas seulement l'auteur) :

    - noms de candidats (nom complet, variantes non ambiguës) : sans casse ni accents ;
    - noms de partis de plusieurs mots : sans casse ni accents ;
    - noms de partis d'un seul mot (Renaissance, Horizons, Reconquête…) : avec la
      majuscule et hors début de phrase (« renaissance industrielle » n'est pas visé) ;
    - sigles (RN, PS, LR, LO, LFI…) : mot entier, en majuscules, casse exacte.
    """

    def __init__(self, cfg: Config):
        names: list[str] = []
        single: set[str] = set()
        acronyms: set[str] = set()
        for c in cfg.candidates:
            names += c.attribution_names
            # Variantes ambiguës (« Philippe », « Hollande », « MLP »…) : non utilisées
            # pour attribuer une vidéo, mais un nom propre dans une position reste
            # interdit -> casse exacte, hors début de phrase (ou sigle exact).
            attr = {normalize_text(n) for n in c.attribution_names}
            for alias in c.search_names:
                if normalize_text(alias) in attr:
                    continue
                if alias.isupper() and len(alias) >= 2:
                    acronyms.add(alias.strip())
                elif len(normalize_text(alias)) >= 3:
                    single.add(alias.strip())
            for part in _party_parts(c.party):
                n = normalize_text(part)
                if not n or n in _NON_PARTY:
                    continue
                if len(n.split()) >= 2:
                    names.append(part)
                elif len(n) >= 3:
                    single.add(part)
            for tok in re.split(r"[\s/]+", c.partyShort.split("#")[0]):
                tok = tok.strip()
                if len(tok) >= 2 and tok.upper() == tok and normalize_text(tok) not in _NON_PARTY:
                    acronyms.add(tok)
        self.names = list(dict.fromkeys(names))
        self._single_words = sorted(single)
        self._acronyms = re.compile(
            r"(?<![\w-])(" + "|".join(re.escape(a) for a in sorted(acronyms, key=len, reverse=True)) + r")(?![\w-])"
        ) if acronyms else None

    def hits(self, text: str) -> list[str]:
        found: list[str] = []
        norm = f" {normalize_text(text)} "
        for n in self.names:
            k = normalize_text(n)
            if len(k) >= 3 and f" {k} " in norm:
                found.append(n)
        for w in self._single_words:
            # Mot capitalisé précédé d'un mot (donc pas en tête de phrase).
            if re.search(rf"(?<=[^\s.!?…:])\s+{re.escape(w)}(?![\w-])", text):
                found.append(w)
        if self._acronyms:
            found += self._acronyms.findall(text)
        return list(dict.fromkeys(found))


# ---------------------------------------------------------------------------
# Assemblage
# ---------------------------------------------------------------------------


@dataclass
class _Pos:
    stance: str
    clips: dict[str, dict[str, Any]] = field(default_factory=dict)
    fresh: bool = False
    #: Origine de ``stance`` : "auto" (ce passage), "previous" (fichier précédent), "manual".
    source: str = "auto"
    #: Autres formulations possibles (positions des autres extraits, version précédente).
    alternatives: list[str] = field(default_factory=list)


@dataclass
class _Topic:
    id: str
    themeId: str
    question: str
    context: str | None = None
    keywords: list[str] = field(default_factory=list)
    positions: dict[str, _Pos] = field(default_factory=dict)


def _clip_sort_key(c: dict[str, Any]) -> tuple[str, str]:
    return (str(c.get("publishedAt", "")), c["id"])


def _overlapping_fresh(clip: dict[str, Any], candidate_id: str,
                       fresh_spans: dict[tuple[str, str], list[tuple[float, float, str]]]) -> str | None:
    """Id de l'extrait de ce passage qui recouvre ``clip`` (même vidéo, même candidat)
    à plus de 50 %, sinon None."""
    if clip.get("platform") != "youtube" or not clip.get("videoId"):
        return None
    a, b = clip.get("start"), clip.get("end")
    if not isinstance(a, (int, float)) or not isinstance(b, (int, float)):
        return None
    best: tuple[float, str] | None = None
    for fa, fb, fid in fresh_spans.get((clip["videoId"], candidate_id), []):
        r = overlap_ratio((float(a), float(b)), (fa, fb))
        if r > 0.5 and (best is None or r > best[0]):
            best = (r, fid)
    return best[1] if best else None


def build_content(
    cfg: Config, state: WorkState, previous: dict[str, Any] | None, *,
    manual_only: bool = False, http: httpx.Client | None = None, generated_at: str | None = None,
) -> tuple[dict[str, Any], BuildStats]:
    stats = BuildStats()
    s = cfg.settings
    cand_ids = {c.id for c in cfg.candidates}
    theme_ids = cfg.theme_ids
    topics: dict[str, _Topic] = {}
    used_clip_ids: set[str] = set()
    checker = StanceChecker(cfg)
    #: (videoId, candidat) -> [(début, fin, id)] des extraits produits par CE passage.
    fresh_spans: dict[tuple[str, str], list[tuple[float, float, str]]] = {}
    #: ancien id -> nouvel id quand une nouvelle segmentation remplace un extrait repris.
    superseded_by: dict[str, str] = {}

    # 1. Résultats de ce passage (automatiques).
    if not manual_only:
        videos = {v.id: v for v in state.videos}
        segs = {sg.id: sg for sg in state.segments}
        for td in state.topics:
            if td.themeId not in theme_ids:
                stats.warnings.append(f"Question {td.id} ignorée : thème inconnu {td.themeId}.")
                continue
            t = topics.setdefault(td.id, _Topic(td.id, td.themeId, td.question, td.context, list(td.keywords)))
            for pd in td.positions:
                if pd.candidateId not in cand_ids:
                    continue
                pos = t.positions.setdefault(pd.candidateId, _Pos(stance=pd.stance, fresh=True))
                for sid in pd.segmentIds:
                    sg = segs.get(sid)
                    if sg is None or sg.videoId not in videos or sid in used_clip_ids:
                        continue
                    pos.clips[sid] = clip_from_segment(sg, videos[sg.videoId])
                    pos.alternatives.append(sg.stance)
                    used_clip_ids.add(sid)
                    fresh_spans.setdefault((sg.videoId, pd.candidateId), []).append((sg.start, sg.end, sid))

    # 2. Contenu précédent (continuité : on cumule d'une semaine à l'autre).
    if s.keep_previous and previous and not (previous.get("meta") or {}).get("demo"):
        for pt in previous.get("topics", []):
            if pt.get("themeId") not in theme_ids:
                continue
            t = topics.setdefault(pt["id"], _Topic(pt["id"], pt["themeId"], pt["question"],
                                                   pt.get("context"), list(pt.get("keywords") or [])))
            for pp in pt.get("positions", []):
                if pp.get("candidateId") not in cand_ids:
                    continue
                if pp["candidateId"] in t.positions:
                    pos = t.positions[pp["candidateId"]]
                    if pp.get("stance"):
                        pos.alternatives.append(pp["stance"])
                else:
                    pos = t.positions[pp["candidateId"]] = _Pos(stance=pp.get("stance", ""), source="previous")
                for clip in pp.get("clips", []):
                    cid = clip.get("id")
                    if not cid or cid in used_clip_ids:
                        continue
                    # Même passage re-segmenté avec des bornes un peu différentes : la
                    # version de ce passage remplace l'ancienne (pas de doublon) et
                    # hérite de sa relecture.
                    newer = _overlapping_fresh(clip, pp["candidateId"], fresh_spans)
                    if newer is not None:
                        superseded_by.setdefault(cid, newer)
                        stats.superseded += 1
                        continue
                    pos.clips[cid] = clip
                    used_clip_ids.add(cid)
                    stats.carried_over += 1

    # 3. Extraits manuels (prioritaires sur un même identifiant).
    for mc in cfg.manual_clips:
        label = f"{mc.candidate} / {mc.url}"
        if mc.candidate not in cand_ids:
            stats.manual_skipped.append(f"{label} : candidat inconnu")
            continue
        clip, reason = manual_clip_to_schema(mc, http)
        if clip is None:
            stats.manual_skipped.append(f"{label} : {reason}")
            continue
        tid = mc.topic_id or (slugify(mc.topic_hint) if mc.topic_hint else None)
        if not tid:
            stats.manual_skipped.append(f"{label} : topic_id ou topic_hint requis")
            continue
        if tid not in topics:
            if not mc.topic_hint or not mc.theme:
                stats.manual_skipped.append(f"{label} : question « {tid} » inconnue (préciser topic_hint et theme)")
                continue
            if mc.theme not in theme_ids:
                stats.manual_skipped.append(f"{label} : thème inconnu {mc.theme}")
                continue
            topics[tid] = _Topic(tid, mc.theme, mc.topic_hint.strip(), mc.context, list(mc.keywords))
        t = topics[tid]
        if clip["id"] in used_clip_ids:  # l'extrait manuel remplace la version automatique
            for tt in topics.values():
                for pp in tt.positions.values():
                    pp.clips.pop(clip["id"], None)
        existing = t.positions.get(mc.candidate)
        if existing is not None and mc.stance:
            existing.alternatives.append(mc.stance.strip())
        if existing is None:
            if not mc.stance:
                stats.manual_skipped.append(f"{label} : stance requise (première position sur cette question)")
                continue
            existing = t.positions[mc.candidate] = _Pos(stance=mc.stance.strip(), source="manual")
        existing.clips[clip["id"]] = clip
        used_clip_ids.add(clip["id"])
        stats.manual_added += 1

    # 4. Relectures, plafonds, tri, sérialisation.
    inherited_review: dict[str, Review] = {}
    for old_id, new_id in sorted(superseded_by.items()):
        if old_id in cfg.reviews and new_id not in cfg.reviews and new_id not in inherited_review:
            inherited_review[new_id] = cfg.reviews[old_id]

    def review_for(clip_id: str) -> Review | None:
        return cfg.reviews.get(clip_id) or inherited_review.get(clip_id)

    out_topics: list[dict[str, Any]] = []
    for tid in sorted(topics):
        t = topics[tid]
        positions: list[dict[str, Any]] = []
        for cid in sorted(t.positions):
            pos = t.positions[cid]
            clips: list[dict[str, Any]] = []
            for clip in pos.clips.values():
                reviewed = apply_review(clip, review_for(clip["id"]))
                if reviewed is None:
                    stats.rejected_by_review += 1
                    continue
                clips.append(reviewed)
            clips.sort(key=_clip_sort_key, reverse=True)
            clips = clips[: s.max_clips_per_position]
            if not clips:
                continue
            stance = pos.stance.strip()
            source = pos.source
            for clip in clips:  # une relecture peut corriger la position
                rv = review_for(clip["id"])
                if rv and rv.stance:
                    stance, source = rv.stance.strip(), "review"
                    break
            if not stance:
                stats.warnings.append(f"Position sans « stance » ignorée : {cid} / {tid}.")
                continue
            # Anonymat (test à l'aveugle) : contrôle BLOQUANT sur toutes les sources.
            hits = checker.hits(stance)
            if hits:
                label = f"{cid} / « {tid} » : « {stance} » (contient : {', '.join(hits)})"
                if source in ("manual", "review"):
                    stats.errors.append(
                        f"Position {'manuelle' if source == 'manual' else 'relue'} non anonyme — {label}. "
                        f"Corriger {'manual_clips.yaml' if source == 'manual' else 'reviews.yaml'}."
                    )
                    continue
                clean = next((a.strip() for a in pos.alternatives if a.strip() and not checker.hits(a)), None)
                if clean is None:
                    stats.blocked_stances.append(label)
                    stats.warnings.append(
                        f"La position de {cid} sur « {tid} » contient un nom propre : écartée (à relire, "
                        "voir « Positions écartées »)."
                    )
                    continue
                stats.warnings.append(
                    f"La position de {cid} sur « {tid} » contenait un nom propre : remplacée par la formulation "
                    "anonyme d'un autre extrait."
                )
                stance = clean
            positions.append({"candidateId": cid, "stance": stance, "clips": clips})
        if not positions:
            continue
        topic: dict[str, Any] = {"id": t.id, "themeId": t.themeId, "question": t.question}
        if t.context:
            topic["context"] = t.context
        if t.keywords:
            topic["keywords"] = sorted({k for k in t.keywords if k})
        topic["updatedAt"] = max(str(c["publishedAt"]) for p in positions for c in p["clips"])
        topic["positions"] = positions
        out_topics.append(topic)

    candidates = sorted((candidate_to_schema(c) for c in cfg.candidates), key=lambda c: c["id"])
    notices: list[str] = []
    if cfg.candidates_file.notice:
        notices.append(cfg.candidates_file.notice.strip())
    if any(c.status != "official" for c in cfg.candidates):
        notices.append(UNOFFICIAL_NOTICE)
    notices.append(UNVERIFIED_NOTICE)
    if cfg.media.notice:
        notices.append(cfg.media.notice.strip())

    content = {
        "meta": {
            "schemaVersion": 1,
            "generatedAt": generated_at or datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
            "demo": False,
            "title": s.title,
            "methodology": METHODOLOGY,
            "notices": list(dict.fromkeys(notices)),
        },
        "candidates": candidates,
        "themes": [{"id": t.id, "label": t.label} for t in cfg.themes],
        "topics": out_topics,
    }
    return content, stats


# ---------------------------------------------------------------------------
# Validation / écriture
# ---------------------------------------------------------------------------


def schema_errors(content: dict[str, Any], schema_path: Path) -> list[str]:
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    validator = Draft202012Validator(schema)
    errors = sorted(validator.iter_errors(content), key=lambda e: list(e.absolute_path))
    msgs = [f"{'/'.join(str(p) for p in e.absolute_path) or '(racine)'} : {e.message}" for e in errors]
    # Contraintes non exprimables en JSON Schema.
    seen: set[str] = set()
    for t in content.get("topics", []):
        cands = [p["candidateId"] for p in t["positions"]]
        if len(cands) != len(set(cands)):
            msgs.append(f"topics/{t['id']} : plusieurs positions pour un même candidat")
        for p in t["positions"]:
            for c in p["clips"]:
                if c["id"] in seen:
                    msgs.append(f"clip {c['id']} : identifiant en double")
                seen.add(c["id"])
                if "start" in c and "end" in c and c["end"] <= c["start"]:
                    msgs.append(f"clip {c['id']} : end <= start")
    return msgs


def write_content(content: dict[str, Any], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(dump_json(content), encoding="utf-8")
