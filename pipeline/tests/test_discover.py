from datetime import date

import httpx
import respx

from contrechamp_pipeline.discover.youtube import API_BASE, YouTubeClient, discover, uploads_playlist_id
from contrechamp_pipeline.util import DiskCache

VIDEOS = {
    # id: (channelId, title, duration, embeddable, publishedAt)
    "offAlain001": ("UCaaaaaaaaaaaaaaaaaaaaaa", "Meeting à Lyon", "PT20M", True, "2026-12-10T10:00:00Z"),
    "offAlain002": ("UCaaaaaaaaaaaaaaaaaaaaaa", "Discours", "PT10M", False, "2026-12-09T10:00:00Z"),  # non intégrable
    "offAlain003": ("UCaaaaaaaaaaaaaaaaaaaaaa", "Teaser", "PT10S", True, "2026-12-08T10:00:00Z"),  # trop court
    "offAlain004": ("UCaaaaaaaaaaaaaaaaaaaaaa", "Entretien", "PT5M", True, "2026-12-07T10:00:00Z"),
    "offAlain005": ("UCaaaaaaaaaaaaaaaaaaaaaa", "Ancien", "PT5M", True, "2026-12-06T10:00:00Z"),
    "medDebat001": ("UCmmmmmmmmmmmmmmmmmmmmmm", "Débat Alain Durand face à Zoé Martin", "PT45M", True, "2026-12-11T10:00:00Z"),
    "otherChan01": ("UCoooooooooooooooooooooo", "Alain Durand vu par un youtubeur", "PT8M", True, "2026-12-11T10:00:00Z"),
    "offZoe00001": ("UCzzzzzzzzzzzzzzzzzzzzzz", "Ma proposition", "PT3M", True, "2026-12-05T10:00:00Z"),
}


def _video_item(vid):
    ch, title, dur, emb, pub = VIDEOS[vid]
    return {"id": vid, "snippet": {"channelId": ch, "channelTitle": ch[-4:], "title": title, "description": "",
                                   "publishedAt": pub, "liveBroadcastContent": "none"},
            "contentDetails": {"duration": dur}, "status": {"embeddable": emb, "privacyStatus": "public"}}


def _handler(request: httpx.Request) -> httpx.Response:
    endpoint = request.url.path.rsplit("/", 1)[-1]
    p = request.url.params
    assert p["key"] == "test-key"
    if endpoint == "playlistItems":
        ch = "UC" + p["playlistId"][2:]
        items = [{"contentDetails": {"videoId": v, "videoPublishedAt": VIDEOS[v][4]}}
                 for v in VIDEOS if VIDEOS[v][0] == ch]
        return httpx.Response(200, json={"items": items})
    if endpoint == "search":
        assert p["order"] == "date" and p["type"] == "video" and p["publishedAfter"] == "2026-11-16T00:00:00Z"
        name = p["q"].strip('"')
        items = [{"id": {"videoId": v}, "snippet": {"channelId": VIDEOS[v][0]}}
                 for v in ("medDebat001", "otherChan01") if name in VIDEOS[v][1]]
        return httpx.Response(200, json={"items": items})
    if endpoint == "videos":
        assert "statistics" not in p["part"]  # jamais de vues ni de likes
        return httpx.Response(200, json={"items": [_video_item(v) for v in p["id"].split(",") if v in VIDEOS]})
    raise AssertionError(f"inattendu : {request.url}")


@respx.mock
def test_discover_fair_caps_and_filters(cfg, tmp_path):
    respx.get(url__startswith=API_BASE).mock(side_effect=_handler)
    client = YouTubeClient(api_key="test-key", cache=DiskCache(tmp_path, "yt"))
    res = discover(cfg, client, date(2026, 11, 16))
    by_id = {v.id: v for v in res.videos}
    # Alain : plafond 2, alternance officiel / média, plus récent d'abord
    alain = [v for v in res.videos if "alain-durand" in v.candidateIds]
    assert {v.id for v in alain} == {"offAlain001", "medDebat001"}
    assert "offAlain002" not in by_id and "offAlain003" not in by_id  # non intégrable / trop court
    assert "otherChan01" not in by_id  # chaîne hors liste médias
    assert by_id["medDebat001"].candidateIds == ["alain-durand", "zoe-martin"]  # débat : 2 candidats
    assert by_id["medDebat001"].origin == "media" and by_id["medDebat001"].sourceName == "Radio Test"
    assert by_id["offZoe00001"].origin == "official"
    assert all("paul-ancien" not in v.candidateIds for v in res.videos)  # retiré : non recherché
    assert res.quota_used == 2 * 100 + 2 + 2  # 2 recherches + 2 playlists + 2 lots de détails
    # Relance : tout vient du cache, aucun quota consommé
    client2 = YouTubeClient(api_key="test-key", cache=DiskCache(tmp_path, "yt"))
    res2 = discover(cfg, client2, date(2026, 11, 16))
    assert client2.quota_used == 0 and [v.id for v in res2.videos] == [v.id for v in res.videos]


@respx.mock
def test_quota_budget_reduces_search_equally(cfg, tmp_path):
    respx.get(url__startswith=API_BASE).mock(side_effect=_handler)
    cfg.settings.youtube_quota_budget = 250  # moins d'une recherche par candidat
    res = discover(cfg, YouTubeClient(api_key="test-key", cache=DiskCache(tmp_path, "yt")), date(2026, 11, 16))
    assert any("Quota YouTube limité" in w for w in res.warnings)
    assert all(v.origin == "official" for v in res.videos)


def test_uploads_playlist_id():
    assert uploads_playlist_id("UCabc") == "UUabc"
