"""Segmentation : idées exprimées par chaque candidat dans chaque vidéo (Claude)."""

from __future__ import annotations

import logging
from difflib import SequenceMatcher
from typing import Iterable

from pydantic import BaseModel, Field

from .config import CandidateConfig, Config, Settings
from .llm import ClaudeClient, OutputTruncated
from .models import Cue, Segment, Video
from .prompts import segment_system
from .transcripts import cues_text, format_for_prompt
from .util import normalize_text, ordered_map, round_sec

log = logging.getLogger("contrechamp.segment")


# ---------------------------------------------------------------------------
# Sortie structurée attendue de Claude
# ---------------------------------------------------------------------------


class SegmentOut(BaseModel):
    start: float = Field(description="Début en secondes (horodatage d'une ligne)")
    end: float = Field(description="Fin en secondes")
    speaker_is_candidate: bool
    summary: str
    quote: str
    theme_id: str
    question: str
    stance: str
    keywords: list[str]


class SegmentsOut(BaseModel):
    segments: list[SegmentOut]


# ---------------------------------------------------------------------------
# Fonctions pures (testées)
# ---------------------------------------------------------------------------


def chunk_cues(cues: list[Cue], chunk_seconds: float, overlap_seconds: float) -> list[list[Cue]]:
    """Découpe en fenêtres de ``chunk_seconds`` qui se chevauchent de ``overlap_seconds``."""
    if not cues:
        return []
    total_end = cues[-1].end
    if total_end <= chunk_seconds:
        return [cues]
    step = max(chunk_seconds - overlap_seconds, 1.0)
    chunks: list[list[Cue]] = []
    t = 0.0
    while t < total_end:
        part = [c for c in cues if c.start >= t and c.start < t + chunk_seconds]
        if part:
            chunks.append(part)
        if t + chunk_seconds >= total_end:
            break
        t += step
    return chunks


def snap_bounds(cues: list[Cue], start: float, end: float) -> tuple[float, float]:
    """Aligne ``start`` sur le début d'une ligne et ``end`` sur la fin d'une ligne."""
    starts = [c for c in cues if c.start <= start + 0.5]
    s = starts[-1].start if starts else cues[0].start
    ends = [c for c in cues if c.end >= end - 0.5]
    e = ends[0].end if ends else cues[-1].end
    return s, e


def fuzzy_contains(quote: str, text: str, threshold: float = 0.75) -> bool:
    """Vrai si ``quote`` figure (à peu près mot pour mot) dans ``text``."""
    q = normalize_text(quote)
    t = normalize_text(text)
    if not q or not t:
        return False
    if q in t:
        return True
    qt, tt = q.split(), t.split()
    n = len(qt)
    if n == 0 or len(tt) < max(n // 2, 1):
        return False
    best = 0.0
    for size in {n, max(n - 2, 1), n + 2}:
        for i in range(0, max(len(tt) - size + 1, 1)):
            r = SequenceMatcher(None, qt, tt[i:i + size], autojunk=False).ratio()
            if r > best:
                best = r
                if best >= threshold:
                    return True
    return best >= threshold


def validate_segment(
    raw: SegmentOut, cues: list[Cue], video_duration: float, settings: Settings, theme_ids: set[str],
) -> tuple[tuple[float, float] | None, str]:
    """Valide un segment proposé. Renvoie ((start, end) alignés, "ok") ou (None, raison)."""
    if not raw.speaker_is_candidate:
        return None, "locuteur différent du candidat"
    if not cues:
        return None, "transcription vide"
    if raw.end <= raw.start:
        return None, "fin <= début"
    if raw.start < 0 or (video_duration > 0 and raw.start >= video_duration):
        return None, "début hors de la vidéo"
    if raw.theme_id not in theme_ids:
        return None, f"thème inconnu ({raw.theme_id})"
    for name, value in (("summary", raw.summary), ("quote", raw.quote), ("question", raw.question), ("stance", raw.stance)):
        if not value or not value.strip():
            return None, f"champ vide : {name}"
    start, end = snap_bounds(cues, raw.start, raw.end)
    if video_duration > 0:
        end = min(end, video_duration)
    if end <= start:
        return None, "bornes incohérentes après alignement"
    dur = end - start
    if dur < settings.min_segment_seconds:
        return None, f"trop court ({dur:.0f} s)"
    if dur > settings.max_segment_seconds:
        return None, f"trop long ({dur:.0f} s)"
    window = cues_text(cues, start - 3, end + 3)
    if not fuzzy_contains(raw.quote, window, settings.quote_match_threshold):
        return None, "citation absente de la transcription"
    return (round_sec(start), round_sec(end)), "ok"


def dedupe_segments(segments: Iterable[Segment]) -> list[Segment]:
    """Supprime les doublons (chevauchement > 50 % pour la même vidéo et le même candidat)."""
    kept: list[Segment] = []
    for seg in segments:
        dup = False
        for k in kept:
            if k.videoId == seg.videoId and k.candidateId == seg.candidateId:
                inter = min(k.end, seg.end) - max(k.start, seg.start)
                shorter = min(k.end - k.start, seg.end - seg.start)
                if shorter > 0 and inter / shorter > 0.5:
                    dup = True
                    break
        if not dup:
            kept.append(seg)
    return kept


def segment_id(video_id: str, start: float, taken: set[str]) -> str:
    base = f"yt-{video_id}-{int(start)}"
    sid, n = base, 2
    while sid in taken:
        sid, n = f"{base}-{n}", n + 1
    taken.add(sid)
    return sid


# ---------------------------------------------------------------------------
# Étape
# ---------------------------------------------------------------------------


def _user_prompt(video: Video, cand: CandidateConfig, others: list[str], cues: list[Cue]) -> str:
    lines = [
        f"CANDIDAT : {cand.name} ({cand.party})",
        f"Variantes du nom : {', '.join(cand.search_names)}",
        f"VIDÉO : « {video.title} »",
        f"Chaîne : {video.channelTitle} ({'chaîne officielle' if video.origin == 'official' else 'média'})",
        f"Publiée le : {video.publishedAt[:10]} ; durée : {int(video.durationSec)} s",
    ]
    if others:
        lines.append(f"Autres candidats possiblement présents (à NE PAS extraire ici) : {', '.join(others)}")
    if video.description:
        lines.append(f"Description (début) : {video.description[:500]}")
    lines.append("\nTRANSCRIPTION ([secondes] texte) :\n" + format_for_prompt(cues))
    return "\n".join(lines)


def segment_video_for_candidate(
    llm: ClaudeClient, cfg: Config, video: Video, cand: CandidateConfig, cues: list[Cue],
) -> list[SegmentOut]:
    s = cfg.settings
    system = segment_system(cfg.themes, s.min_segment_seconds, s.max_segment_seconds)
    others = [cfg.candidate_by_id[c].name for c in video.candidateIds if c != cand.id and c in cfg.candidate_by_id]
    out: list[SegmentOut] = []
    pending = chunk_cues(cues, s.chunk_seconds, s.chunk_overlap_seconds)
    while pending:
        chunk = pending.pop(0)
        try:
            res = llm.structured(task="segment", system=system,
                                 user=_user_prompt(video, cand, others, chunk), output=SegmentsOut)
        except OutputTruncated:
            if len(chunk) < 20:
                log.warning("Réponse tronquée même sur un petit morceau (%s) : ignoré.", video.id)
                continue
            mid = len(chunk) // 2
            pending[:0] = [chunk[: mid + 5], chunk[mid - 5:]]
            continue
        if res:
            out.extend(res.segments)
    return out


def run_segmentation(
    cfg: Config, llm: ClaudeClient, videos: list[Video], transcripts: dict[str, list[Cue]],
    candidate_ids: list[str] | None = None, rejected_log: list[str] | None = None,
) -> list[Segment]:
    s = cfg.settings
    jobs: list[tuple[Video, CandidateConfig]] = []
    for cand in cfg.candidates:  # ordre alphabétique
        if candidate_ids and cand.id not in candidate_ids:
            continue
        for v in videos:
            if cand.id in v.candidateIds and transcripts.get(v.id):
                jobs.append((v, cand))

    def work(job: tuple[Video, CandidateConfig]) -> list[SegmentOut]:
        v, c = job
        return segment_video_for_candidate(llm, cfg, v, c, transcripts[v.id])

    results = ordered_map(work, jobs, workers=s.concurrency)

    taken: set[str] = set()
    segments: list[Segment] = []
    for (v, cand), raws in zip(jobs, results, strict=True):
        cues = transcripts[v.id]
        valid: list[Segment] = []
        for raw in sorted(raws, key=lambda r: r.start):
            bounds, reason = validate_segment(raw, cues, v.durationSec, s, cfg.theme_ids)
            if bounds is None:
                if rejected_log is not None:
                    rejected_log.append(f"{cand.id} / {v.id} @ {raw.start:.0f}s : {reason}")
                continue
            valid.append(Segment(
                id="", videoId=v.id, candidateId=cand.id, start=bounds[0], end=bounds[1],
                summary=raw.summary.strip(), quote=raw.quote.strip(), themeId=raw.theme_id,
                question=raw.question.strip(), stance=raw.stance.strip(),
                keywords=[k.strip().lower() for k in raw.keywords if k.strip()][:10],
            ))
        valid = dedupe_segments(valid)[: s.max_segments_per_video]
        for seg in valid:
            seg.id = segment_id(seg.videoId, seg.start, taken)
            segments.append(seg)
    return segments
