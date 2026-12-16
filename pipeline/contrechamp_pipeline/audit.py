"""Audit de neutralité (second passage Claude) sur tous les textes affichés."""

from __future__ import annotations

import logging

from pydantic import BaseModel

from .config import Config
from .llm import ClaudeClient, OutputTruncated
from .models import AuditChange, Segment, TopicDraft
from .prompts import AUDIT_SYSTEM
from .util import contains_name, ordered_map

log = logging.getLogger("contrechamp.audit")


class FlaggedOut(BaseModel):
    item_id: str
    corrected: str
    reason: str


class AuditOut(BaseModel):
    flagged: list[FlaggedOut]


def all_party_names(cfg: Config) -> list[str]:
    names: list[str] = []
    for c in cfg.candidates:
        names += [*c.search_names, c.party]
        if len(c.partyShort) >= 2:
            names.append(c.partyShort)
    return names


def collect_items(cfg: Config, topics: list[TopicDraft], segments: list[Segment]) -> list[tuple[str, str, str]]:
    """[(item_id, type, texte)] — ordre déterministe."""
    used = {sid for t in topics for p in t.positions for sid in p.segmentIds}
    items: list[tuple[str, str, str]] = []
    for t in topics:
        items.append((f"topic:{t.id}:question", "question", t.question))
        if t.context:
            items.append((f"topic:{t.id}:context", "contexte", t.context))
        for p in t.positions:
            items.append((f"pos:{t.id}:{p.candidateId}:stance", "stance", p.stance))
    for sg in sorted(segments, key=lambda s: s.id):
        if sg.id in used:
            items.append((f"seg:{sg.id}:summary", "résumé", sg.summary))
    return items


def apply_change(topics: list[TopicDraft], segments: list[Segment], item_id: str, text: str) -> str | None:
    """Applique une correction ; renvoie l'ancien texte (ou None si l'élément est introuvable)."""
    parts = item_id.split(":")
    if parts[0] == "topic" and len(parts) == 3:
        t = next((t for t in topics if t.id == parts[1]), None)
        if t is None:
            return None
        before = getattr(t, parts[2], None)
        if parts[2] not in ("question", "context") or before is None:
            return None
        setattr(t, parts[2], text)
        return before
    if parts[0] == "pos" and len(parts) == 4:
        t = next((t for t in topics if t.id == parts[1]), None)
        p = next((p for p in (t.positions if t else []) if p.candidateId == parts[2]), None)
        if p is None:
            return None
        before = p.stance
        p.stance = text
        return before
    if parts[0] == "seg" and len(parts) == 3:
        sg = next((s for s in segments if s.id == parts[1]), None)
        if sg is None:
            return None
        before = sg.summary
        sg.summary = text
        return before
    return None


def run_audit(cfg: Config, llm: ClaudeClient, topics: list[TopicDraft], segments: list[Segment]) -> list[AuditChange]:
    names = all_party_names(cfg)
    items = collect_items(cfg, topics, segments)
    size = max(cfg.settings.audit_batch_size, 5)
    batches = [items[i:i + size] for i in range(0, len(items), size)]

    def work(batch: list[tuple[str, str, str]]) -> list[FlaggedOut]:
        pending = [batch]
        out: list[FlaggedOut] = []
        while pending:
            b = pending.pop(0)
            lines = []
            for iid, kind, text in b:
                hint = " [contient un nom de candidat ou de parti]" if kind == "stance" and contains_name(text, names) else ""
                lines.append(f"- {iid} ({kind}){hint} : {text}")
            try:
                res = llm.structured(task="audit", system=AUDIT_SYSTEM,
                                     user="TEXTES À AUDITER :\n" + "\n".join(lines), output=AuditOut)
            except OutputTruncated:
                if len(b) > 5:
                    pending[:0] = [b[: len(b) // 2], b[len(b) // 2:]]
                continue
            if res:
                out.extend(res.flagged)
        return out

    results = ordered_map(work, batches, workers=cfg.settings.concurrency)
    valid_ids = {iid for iid, _, _ in items}
    changes: list[AuditChange] = []
    for flagged in results:
        for f in flagged:
            corrected = f.corrected.strip()
            if f.item_id not in valid_ids or not corrected:
                continue
            before = apply_change(topics, segments, f.item_id, corrected)
            if before is None or before == corrected:
                continue
            field_name = f.item_id.rsplit(":", 1)[-1]
            changes.append(AuditChange(itemId=f.item_id, field=field_name, before=before,
                                       after=corrected, reason=f.reason.strip()))
    log.info("Audit : %d texte(s) examiné(s), %d correction(s).", len(items), len(changes))
    return changes
