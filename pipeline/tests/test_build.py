import json

import httpx
import respx

from contrechamp_pipeline.build import build_content, manual_clip_to_schema, schema_errors
from contrechamp_pipeline.config import ManualClip, Review
from contrechamp_pipeline.models import PositionDraft, Segment, TopicDraft, Video, WorkState


def _state():
    v = Video(id="AbCdEfGhIjK", title="Débat sur les retraites", channelId="UCm", channelTitle="Radio Test",
              publishedAt="2026-12-12T08:00:00Z", durationSec=900, origin="media", sourceName="Radio Test",
              candidateIds=["alain-durand", "zoe-martin"], description="x")
    s1 = Segment(id="yt-AbCdEfGhIjK-20", videoId=v.id, candidateId="zoe-martin", start=20, end=80.5,
                 summary="Elle propose de fixer l'âge légal à 63 ans.", quote="je propose", themeId="retraites",
                 question="Quel âge légal ?", stance="Fixer l'âge légal à 63 ans.")
    s2 = Segment(id="yt-AbCdEfGhIjK-300", videoId=v.id, candidateId="alain-durand", start=300, end=360,
                 summary="Il défend 64 ans.", quote="je défends", themeId="retraites",
                 question="Quel âge légal ?", stance="Alain Durand veut 64 ans.")
    t = TopicDraft(id="quel-age-legal-de-depart-a-la-retraite", themeId="retraites",
                   question="Quel âge légal de départ à la retraite ?", keywords=["retraite"],
                   positions=[PositionDraft(candidateId="zoe-martin", stance=s1.stance, segmentIds=[s1.id]),
                              PositionDraft(candidateId="alain-durand", stance=s2.stance, segmentIds=[s2.id])])
    return WorkState(videos=[v], segments=[s1, s2], topics=[t])


def test_build_full_validates_schema(cfg):
    content, stats = build_content(cfg, _state(), None, generated_at="2026-12-16T10:00:00Z")
    assert schema_errors(content, cfg.paths.schema) == []
    cand = {c["id"]: c for c in content["candidates"]}
    assert "aliases" not in cand["zoe-martin"] and "sources" not in cand["zoe-martin"]
    assert "x" not in cand["zoe-martin"]["socials"]  # URL non https écartée
    assert "youtubeChannelId" not in cand["alain-durand"]
    topic = next(t for t in content["topics"] if t["id"] == "quel-age-legal-de-depart-a-la-retraite")
    zoe = next(p for p in topic["positions"] if p["candidateId"] == "zoe-martin")
    clip = next(c for c in zoe["clips"] if c["platform"] == "youtube")
    assert clip["durationSec"] == 60.5 and clip["verified"] is False
    assert clip["thumbnail"] == "https://i.ytimg.com/vi/AbCdEfGhIjK/hqdefault.jpg"
    assert clip["sourceType"] == "debate"
    # TikTok manuel vérifié fusionné dans la même question (topic_hint -> même slug)
    assert any(c["platform"] == "tiktok" and c["verified"] for c in zoe["clips"])
    # Avertissement : nom propre dans une position
    assert any("alain-durand" in w and "nom propre" in w for w in stats.warnings)
    meta = content["meta"]
    assert meta["demo"] is False and meta["schemaVersion"] == 1 and meta["title"] == "Présidentielle 2027"
    assert any("Conseil constitutionnel" in n for n in meta["notices"])
    # Ordre stable
    assert [t["id"] for t in content["topics"]] == sorted(t["id"] for t in content["topics"])
    assert [c["id"] for c in content["candidates"]] == sorted(cand)


def test_build_is_deterministic(cfg):
    a, _ = build_content(cfg, _state(), None, generated_at="2026-12-16T10:00:00Z")
    b, _ = build_content(cfg, _state(), None, generated_at="2026-12-16T10:00:00Z")
    assert json.dumps(a) == json.dumps(b)


def test_reviews_and_previous(cfg):
    cfg.reviews["yt-AbCdEfGhIjK-300"] = Review(rejected=True)
    cfg.reviews["yt-AbCdEfGhIjK-20"] = Review(verified=True, summary="Résumé relu.", end="1:30")
    previous = {"meta": {"demo": False}, "topics": [{
        "id": "ancienne-question", "themeId": "sante", "question": "Quelle politique pour l'hôpital ?",
        "updatedAt": "2026-10-01", "positions": [
            {"candidateId": "alain-durand", "stance": "Recruter des soignants.", "clips": [
                {"id": "old-1", "platform": "youtube", "url": "https://www.youtube.com/watch?v=ZZZZZZZZZZZ",
                 "videoId": "ZZZZZZZZZZZ", "sourceTitle": "t", "sourceName": "n", "sourceType": "interview",
                 "publishedAt": "2026-10-01", "summary": "Il propose…", "verified": True}]},
            {"candidateId": "candidat-supprime", "stance": "x", "clips": []}]}]}
    content, stats = build_content(cfg, _state(), previous, generated_at="2026-12-16T10:00:00Z")
    assert schema_errors(content, cfg.paths.schema) == []
    ids = {t["id"] for t in content["topics"]}
    assert "ancienne-question" in ids and stats.carried_over == 1
    topic = next(t for t in content["topics"] if t["id"] == "quel-age-legal-de-depart-a-la-retraite")
    zoe = next(p for p in topic["positions"] if p["candidateId"] == "zoe-martin")
    yt = next(c for c in zoe["clips"] if c["id"] == "yt-AbCdEfGhIjK-20")
    assert yt["verified"] is True and yt["summary"] == "Résumé relu." and yt["durationSec"] == 70
    alain = next(p for p in topic["positions"] if p["candidateId"] == "alain-durand")
    assert all(c["id"] != "yt-AbCdEfGhIjK-300" for c in alain["clips"])  # rejeté
    assert stats.rejected_by_review == 1


def test_demo_previous_is_ignored(cfg):
    content, stats = build_content(cfg, WorkState(), {"meta": {"demo": True}, "topics": [{"id": "x"}]},
                                   manual_only=True)
    assert stats.carried_over == 0


def test_manual_clip_conversion_and_skips(cfg):
    content, stats = build_content(cfg, WorkState(), None, manual_only=True, generated_at="2026-12-16T10:00:00Z")
    assert schema_errors(content, cfg.paths.schema) == []
    assert stats.manual_added == 3
    reasons = " ".join(stats.manual_skipped)
    assert "URL non reconnue" in reasons and "candidat inconnu" in reasons
    clips = {c["id"]: c for t in content["topics"] for p in t["positions"] for c in p["clips"]}
    yt = clips["youtube-abcdefghijk-90"]
    assert yt["start"] == 90 and yt["end"] == 180 and yt["durationSec"] == 90 and yt["verified"] is True
    insta = next(c for c in clips.values() if c["platform"] == "instagram")
    assert insta["videoId"] == "CxYz123AbC" and insta["sourceName"] == "Compte officiel"


@respx.mock
def test_tiktok_oembed(cfg):
    route = respx.get("https://www.tiktok.com/oembed").mock(return_value=httpx.Response(
        200, json={"title": "Titre TikTok", "author_name": "zoe.martin", "thumbnail_url": "https://p16.example/t.jpg"}))
    mc = ManualClip(url="https://www.tiktok.com/@zoe.martin/video/7400000000000000009", candidate="zoe-martin",
                    topic_id="x", summary="Elle dit…", publishedAt="2026-12-01")
    with httpx.Client() as http:
        clip, reason = manual_clip_to_schema(mc, http)
    assert route.called and reason == "ok"
    assert clip["sourceTitle"] == "Titre TikTok" and clip["sourceName"] == "zoe.martin"
    assert clip["thumbnail"] == "https://p16.example/t.jpg" and clip["videoId"] == "7400000000000000009"


@respx.mock
def test_oembed_failure_is_tolerated(cfg):
    respx.get("https://www.tiktok.com/oembed").mock(side_effect=httpx.ConnectError("bloqué"))
    mc = ManualClip(url="https://www.tiktok.com/@a/video/7400000000000000009", candidate="zoe-martin",
                    topic_id="x", summary="Elle dit…", publishedAt="2026-12-01", sourceName="Compte")
    with httpx.Client() as http:
        clip, reason = manual_clip_to_schema(mc, http)
    assert reason == "ok" and clip["sourceTitle"] == "Vidéo publiée par Compte"


def test_schema_errors_detects_duplicates(cfg):
    content, _ = build_content(cfg, _state(), None, generated_at="2026-12-16T10:00:00Z")
    t = content["topics"][0]
    t["positions"].append(dict(t["positions"][0]))
    errs = schema_errors(content, cfg.paths.schema)
    assert any("plusieurs positions" in e for e in errs) and any("en double" in e for e in errs)
