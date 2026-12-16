from types import SimpleNamespace

import pytest

from contrechamp_pipeline.llm import OutputTruncated
from contrechamp_pipeline.models import Segment, Video
from contrechamp_pipeline.segment import (
    SegmentOut, SegmentsOut, chunk_cues, dedupe_segments, fuzzy_contains, run_segmentation,
    snap_bounds, validate_segment,
)

from .conftest import cues_from_text, make_response

LINES = [
    "bonjour et bienvenue dans cette émission",          # 0
    "madame martin votre proposition sur les retraites",  # 10
    "je propose de fixer l'âge légal à soixante-trois ans",  # 20
    "parce que les carrières longues doivent être prises en compte",  # 30
    "et nous financerons cela par une cotisation",  # 40
    "sur les très hauts revenus voilà ma proposition",  # 50
    "merci passons à un autre sujet",  # 60
    "sur l'école je veux des classes de vingt élèves",  # 70
]


def seg(**kw):
    base = dict(start=21, end=58, speaker_is_candidate=True,
                summary="Elle propose de fixer l'âge légal à 63 ans.",
                quote="je propose de fixer l'âge légal à soixante-trois ans",
                theme_id="retraites", question="Quel âge légal de départ à la retraite ?",
                stance="Fixer l'âge légal à 63 ans.", keywords=["retraite", "âge légal"])
    base.update(kw)
    return SegmentOut(**base)


def test_snap_bounds():
    cues = cues_from_text(LINES)
    assert snap_bounds(cues, 21, 58) == (20, 60)
    assert snap_bounds(cues, 0, 500) == (0, 80)


def test_fuzzy_contains():
    text = "je propose de fixer l'âge légal à soixante-trois ans parce que"
    assert fuzzy_contains("Je propose de fixer l’âge légal à soixante trois ans", text)
    assert fuzzy_contains("je propose de fixer l'âge légal a 63 soixante-trois ans", text, 0.75)
    assert not fuzzy_contains("nous allons supprimer l'impôt sur le revenu", text)


def test_validate_ok(cfg):
    cues = cues_from_text(LINES)
    bounds, reason = validate_segment(seg(), cues, 80, cfg.settings, cfg.theme_ids)
    assert reason == "ok" and bounds == (20, 60)


@pytest.mark.parametrize("override,expected", [
    ({"speaker_is_candidate": False}, "locuteur"),
    ({"end": 10, "start": 20}, "fin <= début"),
    ({"start": 90, "end": 120}, "hors de la vidéo"),
    ({"theme_id": "inexistant"}, "thème inconnu"),
    ({"start": 21, "end": 25}, "trop court"),
    ({"start": 0, "end": 79, "quote": "bonjour et bienvenue dans cette émission"}, None),
    ({"quote": "nous allons supprimer l'impôt sur le revenu"}, "citation absente"),
    ({"stance": "  "}, "champ vide"),
])
def test_validate_rejections(cfg, override, expected):
    cues = cues_from_text(LINES)
    bounds, reason = validate_segment(seg(**override), cues, 80, cfg.settings, cfg.theme_ids)
    if expected is None:
        assert reason == "ok"
    else:
        assert bounds is None and expected in reason


def test_validate_too_long(cfg):
    cues = cues_from_text(LINES * 4)  # 320 s
    bounds, reason = validate_segment(seg(start=0, end=300), cues, 320, cfg.settings, cfg.theme_ids)
    assert bounds is None and "trop long" in reason


def test_chunk_cues_overlap():
    cues = cues_from_text(["x"] * 300)  # 3000 s
    chunks = chunk_cues(cues, 1200, 120)
    assert len(chunks) == 3
    assert chunks[1][0].start == 1080  # chevauchement de 120 s
    assert chunks[-1][-1].start == 2990


def test_dedupe_segments():
    mk = lambda s, e, c="a": Segment(id="", videoId="v", candidateId=c, start=s, end=e, summary="s",
                                    quote="q", themeId="retraites", question="q", stance="s")
    out = dedupe_segments([mk(0, 60), mk(10, 70), mk(10, 70, "b"), mk(100, 160)])
    assert [(s.candidateId, s.start) for s in out] == [("a", 0), ("b", 10), ("a", 100)]


def _video(**kw):
    base = dict(id="AbCdEfGhIjK", title="Entretien", channelId="UCm", channelTitle="Radio Test",
                publishedAt="2026-12-10T08:00:00Z", durationSec=80, origin="media", sourceName="Radio Test",
                candidateIds=["alain-durand", "zoe-martin"])
    base.update(kw)
    return Video(**base)


def test_run_segmentation_with_mocked_claude(cfg, make_llm):
    def handler(kw):
        assert "thinking" not in kw  # jamais de paramètre thinking (adaptatif par défaut)
        assert kw["output_config"]["effort"] == "medium"
        assert kw["output_config"]["format"]["type"] == "json_schema"
        assert "output_format" not in kw
        assert kw["system"][0]["cache_control"] == {"type": "ephemeral"}
        assert kw["fallbacks"] == "default"
        user = kw["messages"][0]["content"]
        if "Zoé Martin" in user.split("\n")[0]:
            return make_response(SegmentsOut(segments=[seg(), seg(start=22, end=59), seg(speaker_is_candidate=False)]))
        if "Alain Durand" in user.split("\n")[0]:
            return make_response(None, stop_reason="refusal",
                                 stop_details=SimpleNamespace(category="other", explanation="test"))
        raise AssertionError(user)

    llm, fake = make_llm(handler)
    rejected: list[str] = []
    segs = run_segmentation(cfg, llm, [_video()], {"AbCdEfGhIjK": cues_from_text(LINES)}, None, rejected)
    assert len(segs) == 1  # doublon et autre locuteur écartés
    assert segs[0].id == "yt-AbCdEfGhIjK-20" and segs[0].candidateId == "zoe-martin"
    assert any("locuteur" in r for r in rejected)
    assert llm.usage.calls == 2 and llm.usage.refusals
    assert llm.usage.cache_read_tokens == 1600
    # Deuxième passage : réponses reprises du cache disque, aucun nouvel appel.
    n = len(fake.messages.calls)
    run_segmentation(cfg, llm, [_video()], {"AbCdEfGhIjK": cues_from_text(LINES)}, ["zoe-martin"])
    assert len(fake.messages.calls) == n


def test_max_tokens_raises(cfg, make_llm):
    llm, _ = make_llm(lambda kw: make_response(None, stop_reason="max_tokens"))
    with pytest.raises(OutputTruncated):
        llm.structured(task="t", system="s", user="u", output=SegmentsOut)


def test_dry_run_makes_no_call(cfg, make_llm):
    llm, fake = make_llm(lambda kw: make_response(SegmentsOut(segments=[])))
    llm.dry_run = True
    assert llm.structured(task="t", system="s", user="u", output=SegmentsOut) is None
    assert fake.messages.calls == []
