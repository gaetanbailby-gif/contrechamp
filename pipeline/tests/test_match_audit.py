from contrechamp_pipeline.audit import AuditOut, FlaggedOut, run_audit
from contrechamp_pipeline.match import (
    FillOut, FillSegmentOut, TopicOut, TopicsOut, build_topics, keyword_windows, run_match,
)
from contrechamp_pipeline.models import Segment, Video

from .conftest import cues_from_text, make_response


def _seg(sid, cand, vid="AbCdEfGhIjK", start=0.0, theme="retraites", stance="Position."):
    return Segment(id=sid, videoId=vid, candidateId=cand, start=start, end=start + 60, summary="Résumé.",
                   quote="q", themeId=theme, question="Quel âge ?", stance=stance, keywords=["retraite"])


def _video(vid, cands, pub="2026-12-10T08:00:00Z"):
    return Video(id=vid, title="Émission", channelId="UCm", channelTitle="Radio Test", publishedAt=pub,
                 durationSec=900, origin="media", sourceName="Radio Test", candidateIds=cands)


def test_build_topics_reuses_previous_and_one_position_per_candidate(cfg):
    segs = [_seg("s1", "zoe-martin", start=0, stance="Ancienne."), _seg("s2", "zoe-martin", vid="NewVideo001", stance="Récente."),
            _seg("s3", "alain-durand", start=100), _seg("s4", "alain-durand", start=300, theme="sante")]
    clusters = {
        "retraites": [TopicOut(id="age-legal-retraite", reuse_existing=True, question="Nouvelle formulation ?",
                               context="", keywords=["âge"], segment_ids=["s1", "s2", "s3", "inconnu"])],
        "sante": [],
    }
    previous = [{"id": "age-legal-retraite", "themeId": "retraites", "question": "Quel âge légal de départ à la retraite ?"}]
    videos = {"AbCdEfGhIjK": _video("AbCdEfGhIjK", []), "NewVideo001": _video("NewVideo001", [], pub="2026-12-14T08:00:00Z")}
    topics = build_topics(cfg, segs, clusters, previous, videos)
    by_id = {t.id: t for t in topics}
    t = by_id["age-legal-retraite"]
    assert t.question == "Quel âge légal de départ à la retraite ?"  # stabilité de la formulation
    assert [p.candidateId for p in t.positions] == ["alain-durand", "zoe-martin"]
    zoe = t.positions[1]
    assert zoe.segmentIds == ["s2", "s1"] and zoe.stance == "Récente."  # plus récent d'abord
    assert any("s4" in p.segmentIds for x in topics for p in x.positions)  # segment non classé conservé


def test_keyword_windows():
    lines = ["intro"] * 20 + ["la retraite à soixante ans", "le système de retraite par points", "la pension minimale"] + ["autre"] * 20
    cues = cues_from_text(lines)
    wins = keyword_windows(cues, ["retraite", "pension", "points"], window=60, min_hits=2)
    assert wins and wins[0][0] == 3
    assert wins[0][1] <= 200 <= wins[0][2]
    assert keyword_windows(cues, ["inexistant"], 60, 1) == []


def test_run_match_with_fill(cfg, make_llm):
    lines = ["bonjour"] * 10 + ["sur la retraite je propose un âge légal à soixante-deux ans pour tous",
                                "avec une pension minimale garantie pour chaque retraité"] + ["autre sujet"] * 10
    transcripts = {"VidAlain001": cues_from_text(lines)}
    videos = [_video("AbCdEfGhIjK", ["zoe-martin"]), _video("VidAlain001", ["alain-durand"])]
    segs = [_seg("s1", "zoe-martin")]

    def handler(kw):
        user = kw["messages"][0]["content"]
        if kw["output_format"] is TopicsOut:
            return make_response(TopicsOut(topics=[TopicOut(
                id="age-legal-retraite", reuse_existing=False, question="Quel âge légal de départ à la retraite ?",
                context="", keywords=["retraite", "âge légal", "pension"], segment_ids=["s1"])]))
        assert kw["output_format"] is FillOut and "CANDIDAT : Alain Durand" in user
        return make_response(FillOut(segments=[FillSegmentOut(
            video_id="VidAlain001", start=100, end=125, speaker_is_candidate=True,
            summary="Il propose un âge légal à 62 ans.", quote="je propose un âge légal à soixante-deux ans pour tous",
            theme_id="retraites", question="Quel âge légal de départ à la retraite ?",
            stance="Un âge légal à 62 ans.", keywords=["retraite"])]))

    llm, fake = make_llm(handler)
    res = run_match(cfg, llm, segs, videos, transcripts, None)
    t = res.topics[0]
    assert t.id == "age-legal-retraite"
    assert [p.candidateId for p in t.positions] == ["alain-durand", "zoe-martin"]
    assert len(res.new_segments) == 1 and res.new_segments[0].via == "fill"
    assert res.new_segments[0].start == 100 and res.new_segments[0].end == 130  # aligné sur la fin de ligne


def test_audit_applies_and_logs(cfg, make_llm):
    from contrechamp_pipeline.models import PositionDraft, TopicDraft
    segs = [_seg("s1", "zoe-martin", stance="Zoé Martin veut 63 ans.")]
    topics = [TopicDraft(id="t1", themeId="retraites", question="Comment enfin sauver nos retraites ?",
                         positions=[PositionDraft(candidateId="zoe-martin", stance="Zoé Martin veut 63 ans.", segmentIds=["s1"])])]

    def handler(kw):
        user = kw["messages"][0]["content"]
        assert "[contient un nom de candidat ou de parti]" in user
        return make_response(AuditOut(flagged=[
            FlaggedOut(item_id="topic:t1:question", corrected="Quel avenir pour le système de retraite ?", reason="présupposé"),
            FlaggedOut(item_id="pos:t1:zoe-martin:stance", corrected="Fixer l'âge légal à 63 ans.", reason="nom propre"),
            FlaggedOut(item_id="seg:inconnu:summary", corrected="x", reason="ignoré"),
        ]))

    llm, _ = make_llm(handler)
    changes = run_audit(cfg, llm, topics, segs)
    assert len(changes) == 2
    assert topics[0].question == "Quel avenir pour le système de retraite ?"
    assert topics[0].positions[0].stance == "Fixer l'âge légal à 63 ans."
    assert changes[0].before == "Comment enfin sauver nos retraites ?"
