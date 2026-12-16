"""Rapprochement : questions canoniques communes + recherche active des contrechamps."""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from typing import Any

from pydantic import BaseModel

from .config import CandidateConfig, Config
from .llm import ClaudeClient, OutputTruncated
from .models import Cue, PositionDraft, Segment, TopicDraft, Video
from .prompts import fill_system, match_system, tag
from .segment import PreviousSpans, SegmentOut, previous_clip_spans, round_robin, segment_id, validate_segment
from .transcripts import format_for_prompt
from .util import normalize_text, ordered_map, seeded_int, slugify

log = logging.getLogger("contrechamp.match")


class TopicOut(BaseModel):
    id: str
    reuse_existing: bool
    question: str
    context: str
    keywords: list[str]
    segment_ids: list[str]


class TopicsOut(BaseModel):
    topics: list[TopicOut]


class FillSegmentOut(SegmentOut):
    video_id: str


class FillOut(BaseModel):
    segments: list[FillSegmentOut]


@dataclass
class MatchResult:
    topics: list[TopicDraft] = field(default_factory=list)
    new_segments: list[Segment] = field(default_factory=list)
    log: list[str] = field(default_factory=list)


# ---------------------------------------------------------------------------
# Regroupement
# ---------------------------------------------------------------------------


def previous_topics(previous: dict[str, Any] | None) -> list[dict[str, Any]]:
    if not previous or (previous.get("meta") or {}).get("demo"):
        return []
    return [t for t in previous.get("topics", []) if isinstance(t, dict) and t.get("id")]


def _cluster_theme(
    llm: ClaudeClient, cfg: Config, theme_id: str, segs: list[Segment], existing: list[dict[str, Any]],
) -> list[TopicOut]:
    system = match_system(cfg.themes)
    names = cfg.candidate_by_id
    out: list[TopicOut] = []
    batches = [segs[i:i + 120] for i in range(0, len(segs), 120)]
    known = list(existing)
    while batches:
        batch = batches.pop(0)
        known_lines = [f"- {t['id']} | {t['question']} | {', '.join(t.get('keywords') or [])}" for t in known]
        seg_lines = []
        for sg in batch:
            who = names[sg.candidateId].name if sg.candidateId in names else sg.candidateId
            seg_lines.append(f"- {sg.id} | {who} | {sg.question} | {sg.stance} | {sg.summary}")
        lines = [f"THÈME : {theme_id}", "", "QUESTIONS EXISTANTES (id | question | mots-clés) :",
                 tag("questions_existantes", "\n".join(known_lines) or "(aucune)"), "",
                 "EXTRAITS (id | candidat | question proposée | position | résumé) :",
                 tag("extraits", "\n".join(seg_lines))]
        try:
            res = llm.structured(task="match", system=system, user="\n".join(lines), output=TopicsOut)
        except OutputTruncated:
            if len(batch) <= 10:
                continue
            half = len(batch) // 2
            batches[:0] = [batch[:half], batch[half:]]
            continue
        if not res:
            continue
        out.extend(res.topics)
        for t in res.topics:
            if not any(k["id"] == t.id for k in known):
                known.append({"id": t.id, "question": t.question, "keywords": t.keywords})
    return out


def build_topics(
    cfg: Config, segments: list[Segment], clusters: dict[str, list[TopicOut]],
    previous: list[dict[str, Any]], videos: dict[str, Video],
) -> list[TopicDraft]:
    """Transforme les regroupements en TopicDraft (ids stables, ≤ 1 position par candidat)."""
    seg_by_id = {s.id: s for s in segments}
    prev_by_id = {t["id"]: t for t in previous}
    assigned: set[str] = set()
    topics: dict[str, TopicDraft] = {}
    seg_topic: dict[str, str] = {}

    def ensure_topic(tid: str, theme_id: str, question: str, context: str | None, keywords: list[str]) -> str:
        prev = prev_by_id.get(tid)
        if tid in topics:
            if topics[tid].themeId == theme_id:
                topics[tid].keywords = sorted(set(topics[tid].keywords) | {k.lower() for k in keywords})
                return tid
            n = 2
            while f"{tid}-{n}" in topics or f"{tid}-{n}" in prev_by_id:
                n += 1
            tid = f"{tid}-{n}"
            prev = None
        elif prev and prev.get("themeId") != theme_id:
            n = 2
            while f"{tid}-{n}" in topics or f"{tid}-{n}" in prev_by_id:
                n += 1
            tid, prev = f"{tid}-{n}", None
        topics[tid] = TopicDraft(
            id=tid, themeId=theme_id,
            # Stabilité : une question déjà publiée garde sa formulation.
            question=(prev or {}).get("question") or question.strip(),
            context=((prev or {}).get("context") or context or "").strip() or None,
            keywords=sorted({k.strip().lower() for k in [*keywords, *((prev or {}).get("keywords") or [])] if k.strip()}),
        )
        return tid

    for theme_id in sorted(clusters):
        for t in clusters[theme_id]:
            tid = slugify(t.id)
            if not t.reuse_existing and tid in prev_by_id and prev_by_id[tid].get("themeId") != theme_id:
                tid = slugify(t.question)
            ids = [sid for sid in t.segment_ids if sid in seg_by_id and sid not in assigned]
            if not ids:
                continue
            tid = ensure_topic(tid, theme_id, t.question, t.context, t.keywords)
            for sid in ids:
                assigned.add(sid)
                seg_topic[sid] = tid
    # Extraits laissés de côté : question propre (aucune donnée perdue).
    for sg in segments:
        if sg.id not in assigned:
            tid = ensure_topic(slugify(sg.question), sg.themeId, sg.question, None, sg.keywords)
            seg_topic[sg.id] = tid

    for sid, tid in seg_topic.items():
        sg = seg_by_id[sid]
        topic = topics[tid]
        pos = next((p for p in topic.positions if p.candidateId == sg.candidateId), None)
        if pos is None:
            topic.positions.append(PositionDraft(candidateId=sg.candidateId, stance=sg.stance, segmentIds=[sid]))
        else:
            pos.segmentIds.append(sid)

    def recency(sid: str) -> tuple[str, float]:
        sg = seg_by_id[sid]
        return (videos[sg.videoId].publishedAt if sg.videoId in videos else "", -sg.start)

    for topic in topics.values():
        for pos in topic.positions:
            pos.segmentIds.sort(key=recency, reverse=True)
            pos.stance = seg_by_id[pos.segmentIds[0]].stance  # position du plus récent
        topic.positions.sort(key=lambda p: p.candidateId)
    return sorted(topics.values(), key=lambda t: t.id)


# ---------------------------------------------------------------------------
# Contrechamps : recherche des positions manquantes
# ---------------------------------------------------------------------------


def keyword_windows(
    cues: list[Cue], keywords: list[str], window: float, min_hits: int,
) -> list[tuple[int, float, float]]:
    """Fenêtres glissantes contenant au moins ``min_hits`` mots-clés distincts.

    Renvoie [(score, start, end)] sans chevauchement, meilleur score d'abord."""
    kws = {normalize_text(k) for k in keywords if len(normalize_text(k)) >= 3}
    if not cues or not kws:
        return []
    found: list[tuple[int, float, float]] = []
    step = window / 2
    t, last = cues[0].start, cues[-1].end
    while t < last:
        text = " " + normalize_text(" ".join(c.text for c in cues if c.start >= t and c.start < t + window)) + " "
        score = sum(1 for k in kws if f" {k} " in text)
        if score >= min_hits:
            found.append((score, t, min(t + window, last)))
        t += step
    found.sort(key=lambda w: (-w[0], w[1]))
    kept: list[tuple[int, float, float]] = []
    for w in found:
        if all(w[2] <= k[1] or w[1] >= k[2] for k in kept):
            kept.append(w)
    return kept


def _question_keywords(topic: TopicDraft) -> list[str]:
    stop = {"quel", "quelle", "quels", "quelles", "faut", "il", "pour", "dans", "avec", "les", "des",
            "une", "un", "la", "le", "du", "de", "et", "ou", "en", "sur", "par", "doit", "elle"}
    words = [w for w in re.findall(r"\w+", normalize_text(topic.question)) if w not in stop and len(w) > 3]
    return list(dict.fromkeys([*topic.keywords, *words]))


def run_fill(
    cfg: Config, llm: ClaudeClient, topics: list[TopicDraft], segments: list[Segment],
    videos: dict[str, Video], transcripts: dict[str, list[Cue]], candidate_ids: list[str] | None,
    result: MatchResult, *, seed: str = "", previous_spans: PreviousSpans | None = None,
) -> None:
    s = cfg.settings
    cands = [c for c in cfg.candidates if c.status != "withdrawn" and (not candidate_ids or c.id in candidate_ids)]
    # (topic, candidat, [(video, start, end)])
    per_cand: dict[str, list[tuple[TopicDraft, CandidateConfig, list[tuple[Video, float, float]]]]] = {}
    for topic in topics:
        present = {p.candidateId for p in topic.positions}
        kws = _question_keywords(topic)
        for cand in cands:
            if cand.id in present:
                continue
            wins: list[tuple[int, str, Video, float, float]] = []
            for v in videos.values():
                if cand.id not in v.candidateIds or not transcripts.get(v.id):
                    continue
                for score, a, b in keyword_windows(transcripts[v.id], kws, s.fill_window_seconds, s.fill_min_keyword_hits):
                    wins.append((score, v.publishedAt, v, a, b))
            if not wins:
                continue
            # Meilleur score d'abord, puis le plus récent, puis le plus tôt dans la vidéo.
            wins = sorted(wins, key=lambda w: (-w[0], _neg(w[1]), w[3]))[: s.fill_max_windows]
            per_cand.setdefault(cand.id, []).append((topic, cand, [(w[2], w[3], w[4]) for w in wins]))

    # Budget d'appels réparti équitablement : tour par tour entre candidats, avec un
    # point de départ qui tourne à chaque tour et à chaque passage (graine) ; les
    # questions de chaque candidat sont mélangées de façon déterministe (pas
    # d'avantage permanent aux identifiants en tête de l'alphabet).
    for cid in per_cand:
        per_cand[cid].sort(key=lambda job: (seeded_int("fill-topic", seed, job[0].id), job[0].id))
    jobs: list[tuple[TopicDraft, CandidateConfig, list[tuple[Video, float, float]]]] = (
        round_robin(per_cand, f"fill|{seed}")[: max(s.fill_max_calls, 0)]
    )
    skipped = sum(len(v) for v in per_cand.values()) - len(jobs)
    if skipped > 0:
        result.log.append(f"Contrechamps : {skipped} recherche(s) non effectuée(s) (plafond fill_max_calls atteint, "
                          f"réparti tour par tour, départ tournant ; graine « {seed} »).")

    system = fill_system(cfg.themes, s.min_segment_seconds, s.max_segment_seconds)

    def work(job: tuple[TopicDraft, CandidateConfig, list[tuple[Video, float, float]]]) -> FillOut | None:
        topic, cand, wins = job
        parts = ["QUESTION :", tag("question", topic.question), f"THÈME : {topic.themeId}",
                 f"CANDIDAT : {cand.name} ({cand.party})", ""]
        for v, a, b in wins:
            cues = [c for c in transcripts[v.id] if c.start >= a - 30 and c.start <= b + 30]
            parts.append(f"--- PASSAGE video_id={v.id} (publiée le {v.publishedAt[:10]})")
            parts.append(tag("passage", f"Titre : {v.title}\nChaîne : {v.channelTitle}\n\n{format_for_prompt(cues)}",
                             video_id=v.id))
        try:
            return llm.structured(task="fill", system=system, user="\n".join(parts), output=FillOut)
        except OutputTruncated:
            return None

    outs = ordered_map(work, jobs, workers=s.concurrency)
    taken = {sg.id for sg in segments}
    for (topic, cand, job_wins), res in zip(jobs, outs, strict=True):
        if not res:
            continue
        allowed = {v.id for v, _, _ in job_wins}
        added: list[Segment] = []
        for raw in res.segments:
            if raw.video_id not in allowed:
                continue
            raw.theme_id = topic.themeId
            v = videos[raw.video_id]
            bounds, reason = validate_segment(raw, transcripts[v.id], v.durationSec, s, cfg.theme_ids)
            if bounds is None:
                result.log.append(f"Contrechamp écarté {cand.id} / {topic.id} : {reason}")
                continue
            if any(o.videoId == v.id and o.candidateId == cand.id and min(o.end, bounds[1]) - max(o.start, bounds[0]) > 0
                   for o in segments + result.new_segments + added):
                continue
            seg = Segment(
                id=segment_id(v.id, bounds[0], taken, candidate_id=cand.id, end=bounds[1],
                              previous=previous_spans),
                videoId=v.id, candidateId=cand.id,
                start=bounds[0], end=bounds[1], summary=raw.summary.strip(), quote=raw.quote.strip(),
                themeId=topic.themeId, question=topic.question, stance=raw.stance.strip(),
                keywords=[k.lower() for k in raw.keywords][:10], via="fill",
            )
            added.append(seg)
        if added:
            added.sort(key=lambda sg: (videos[sg.videoId].publishedAt, -sg.start), reverse=True)
            topic.positions.append(PositionDraft(candidateId=cand.id, stance=added[0].stance,
                                                 segmentIds=[sg.id for sg in added]))
            topic.positions.sort(key=lambda p: p.candidateId)
            result.new_segments.extend(added)
            result.log.append(f"Contrechamp trouvé : {cand.id} sur « {topic.id} » ({len(added)} extrait(s)).")


def _neg(date_str: str) -> str:
    """Clé de tri « plus récent d'abord » pour une date ISO (inversion des chiffres)."""
    return "".join(chr(0x7F - ord(ch)) if ch.isdigit() else ch for ch in date_str)


def run_match(
    cfg: Config, llm: ClaudeClient, segments: list[Segment], videos: list[Video],
    transcripts: dict[str, list[Cue]], previous: dict[str, Any] | None,
    candidate_ids: list[str] | None = None, *, seed: str = "",
) -> MatchResult:
    result = MatchResult()
    prev = previous_topics(previous)
    by_theme: dict[str, list[Segment]] = {}
    for sg in segments:
        by_theme.setdefault(sg.themeId, []).append(sg)
    theme_ids = sorted(by_theme)

    def work(theme_id: str) -> list[TopicOut]:
        existing = [{"id": t["id"], "question": t.get("question", ""), "keywords": t.get("keywords") or []}
                    for t in prev if t.get("themeId") == theme_id]
        segs = sorted(by_theme[theme_id], key=lambda sg: (sg.candidateId, sg.id))
        return _cluster_theme(llm, cfg, theme_id, segs, existing)

    clusters = dict(zip(theme_ids, ordered_map(work, theme_ids, workers=cfg.settings.concurrency), strict=True))
    vids = {v.id: v for v in videos}
    result.topics = build_topics(cfg, segments, clusters, prev, vids)
    if cfg.settings.fill_enabled:
        run_fill(cfg, llm, result.topics, segments, vids, transcripts, candidate_ids, result,
                 seed=seed, previous_spans=previous_clip_spans(previous))
    return result
