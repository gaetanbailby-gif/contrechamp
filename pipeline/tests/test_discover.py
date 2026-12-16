from datetime import date

import httpx
import respx

from parallax_pipeline.config import compute_attribution
from parallax_pipeline.discover.youtube import (
    API_BASE, YouTubeClient, discover, list_recent_uploads, uploads_playlist_id,
)
from parallax_pipeline.util import DiskCache

VIDEOS = {
    # id: (channelId, title, duration, embeddable, publishedAt)
    "offAlain001": ("UCaaaaaaaaaaaaaaaaaaaaaa", "Meeting à Lyon", "PT20M", True, "2026-12-10T10:00:00Z"),
    "offAlain002": ("UCaaaaaaaaaaaaaaaaaaaaaa", "Discours", "PT10M", False, "2026-12-09T10:00:00Z"),  # non intégrable
    "offAlain003": ("UCaaaaaaaaaaaaaaaaaaaaaa", "Teaser", "PT10S", True, "2026-12-08T10:00:00Z"),  # trop court
    "offAlain004": ("UCaaaaaaaaaaaaaaaaaaaaaa", "Entretien", "PT5M", True, "2026-12-07T10:00:00Z"),
    "offAlain005": ("UCaaaaaaaaaaaaaaaaaaaaaa", "Ancien", "PT5M", True, "2026-12-06T10:00:00Z"),
    "medDebat001": ("UCmmmmmmmmmmmmmmmmmmmmmm", "Débat Alain Durand face à Zoé Martin", "PT45M", True, "2026-12-11T10:00:00Z"),
    "medMeteo001": ("UCmmmmmmmmmmmmmmmmmmmmmm", "La météo de Martin", "PT2M", True, "2026-12-11T09:00:00Z"),  # prénom seul
    "medVieux001": ("UCmmmmmmmmmmmmmmmmmmmmmm", "Zoé Martin, il y a longtemps", "PT9M", True, "2026-11-01T10:00:00Z"),
    "otherChan01": ("UCoooooooooooooooooooooo", "Alain Durand vu par un youtubeur", "PT8M", True, "2026-12-11T10:00:00Z"),
    "offZoe00001": ("UCzzzzzzzzzzzzzzzzzzzzzz", "Ma proposition", "PT3M", True, "2026-12-05T10:00:00Z"),
}

LOG: list[str] = []


def _video_item(vid):
    ch, title, dur, emb, pub = VIDEOS[vid]
    return {"id": vid, "snippet": {"channelId": ch, "channelTitle": ch[-4:], "title": title, "description": "",
                                   "publishedAt": pub, "liveBroadcastContent": "none"},
            "contentDetails": {"duration": dur}, "status": {"embeddable": emb, "privacyStatus": "public"}}


def _handler(request: httpx.Request) -> httpx.Response:
    endpoint = request.url.path.rsplit("/", 1)[-1]
    p = request.url.params
    assert p["key"] == "test-key"
    LOG.append(endpoint)
    if endpoint == "playlistItems":
        ch = "UC" + p["playlistId"][2:]
        vids = sorted((v for v in VIDEOS if VIDEOS[v][0] == ch), key=lambda v: VIDEOS[v][4], reverse=True)
        items = []
        for v in vids:
            it = {"contentDetails": {"videoId": v, "videoPublishedAt": VIDEOS[v][4]}}
            if "snippet" in p["part"]:
                it["snippet"] = {"title": VIDEOS[v][1], "description": "", "publishedAt": VIDEOS[v][4]}
            items.append(it)
        return httpx.Response(200, json={"items": items})
    if endpoint == "search":
        raise AssertionError("aucune recherche globale (biais de notoriété)")
    if endpoint == "videos":
        assert "statistics" not in p["part"]  # jamais de vues ni de likes
        return httpx.Response(200, json={"items": [_video_item(v) for v in p["id"].split(",") if v in VIDEOS]})
    raise AssertionError(f"inattendu : {request.url}")


@respx.mock
def test_discover_fair_caps_and_filters(cfg, tmp_path):
    respx.get(url__startswith=API_BASE).mock(side_effect=_handler)
    client = YouTubeClient(api_key="test-key", cache=DiskCache(tmp_path, "yt"))
    res = discover(cfg, client, date(2026, 11, 16))
    assert not res.degraded and sorted(res.order) == ["alain-durand", "zoe-martin"]
    by_id = {v.id: v for v in res.videos}
    # Alain : plafond 2, alternance officiel / média, plus récent d'abord
    alain = [v for v in res.videos if "alain-durand" in v.candidateIds]
    assert {v.id for v in alain} == {"offAlain001", "medDebat001"}
    assert "offAlain002" not in by_id and "offAlain003" not in by_id  # non intégrable / trop court
    assert "otherChan01" not in by_id  # chaîne hors liste médias
    assert "medMeteo001" not in by_id  # « Martin » seul (prénom courant) n'attribue rien
    assert "medVieux001" not in by_id  # hors fenêtre : le parcours s'arrête à `since`
    assert by_id["medDebat001"].candidateIds == ["alain-durand", "zoe-martin"]  # débat : 2 candidats
    assert by_id["medDebat001"].origin == "media" and by_id["medDebat001"].sourceName == "Radio Test"
    assert by_id["offZoe00001"].origin == "official"
    assert all("paul-ancien" not in v.candidateIds for v in res.videos)  # retiré : non recherché
    # 1 page de mises en ligne média + 1 lot de détails + 2 playlists officielles + 1 lot de détails
    assert res.quota_used == 5
    # Relance dans la durée de validité du cache : aucun quota consommé
    client2 = YouTubeClient(api_key="test-key", cache=DiskCache(tmp_path, "yt"))
    res2 = discover(cfg, client2, date(2026, 11, 16))
    assert client2.quota_used == 0 and [v.id for v in res2.videos] == [v.id for v in res.videos]


@respx.mock
def test_quota_shortfall_marks_run_degraded(cfg, tmp_path):
    respx.get(url__startswith=API_BASE).mock(side_effect=_handler)
    cfg.settings.youtube_quota_budget = 3
    res = discover(cfg, YouTubeClient(api_key="test-key", cache=DiskCache(tmp_path, "yt")), date(2026, 11, 16))
    assert res.degraded
    assert any("INCOMPLÈTE" in w and "en cache" in w for w in res.warnings)


@respx.mock
def test_multi_guest_counts_toward_cap(cfg, tmp_path):
    """Une émission à plusieurs invités ne dépasse jamais le plafond d'un candidat."""
    respx.get(url__startswith=API_BASE).mock(side_effect=_handler)
    cfg.settings.max_videos_per_candidate = 1
    cfg.settings.max_official_per_candidate = 1
    res = discover(cfg, YouTubeClient(api_key="test-key", cache=DiskCache(tmp_path, "yt")), date(2026, 11, 16))
    per = {}
    for v in res.videos:
        for c in v.candidateIds:
            per.setdefault(c, []).append(v.id)
    assert all(len(ids) <= 1 for ids in per.values()), per


def test_rotation_depends_on_seed(cfg, tmp_path):
    client = YouTubeClient(api_key=None, cache=DiskCache(tmp_path, "yt"), dry_run=True)
    orders = {tuple(discover(cfg, client, date(2026, 11, 16), seed=f"s{i}").order) for i in range(12)}
    assert len(orders) == 2  # les deux candidats ouvrent tour à tour


@respx.mock
def test_stale_playlist_page_is_refetched(tmp_path):
    """Une page de mises en ligne en cache depuis plus de 12 h est redemandée."""
    now = [1_000_000.0]
    cache = DiskCache(tmp_path, "yt", clock=lambda: now[0])
    pages = [
        {"items": [{"contentDetails": {"videoId": "old00000001", "videoPublishedAt": "2026-11-20T10:00:00Z"}}]},
        {"items": [{"contentDetails": {"videoId": "new00000001", "videoPublishedAt": "2026-12-15T10:00:00Z"}},
                   {"contentDetails": {"videoId": "old00000001", "videoPublishedAt": "2026-11-20T10:00:00Z"}}]},
    ]
    route = respx.get(url__startswith=API_BASE).mock(side_effect=lambda r: httpx.Response(200, json=pages.pop(0)))
    client = YouTubeClient(api_key="k", cache=cache)
    assert list_recent_uploads(client, "UCaaaaaaaaaaaaaaaaaaaaaa", date(2026, 11, 16), 8) == ["old00000001"]
    now[0] += 3600  # 1 h plus tard : cache valide
    assert list_recent_uploads(client, "UCaaaaaaaaaaaaaaaaaaaaaa", date(2026, 11, 16), 8) == ["old00000001"]
    assert route.call_count == 1
    now[0] += 13 * 3600  # 14 h plus tard : périmé -> nouvelle requête
    assert list_recent_uploads(client, "UCaaaaaaaaaaaaaaaaaaaaaa", date(2026, 11, 16), 8) == ["new00000001", "old00000001"]
    assert route.call_count == 2


def test_channel_resolution_cache_never_expires(tmp_path):
    now = [0.0]
    cache = DiskCache(tmp_path, "yt", clock=lambda: now[0])
    client = YouTubeClient(api_key=None, cache=cache)
    cache.set("channels?forHandle=%40x&part=id", {"items": [{"id": "UCx"}]})
    now[0] += 365 * 86400
    assert client.get("channels", {"part": "id", "forHandle": "@x"}) == {"items": [{"id": "UCx"}]}
    cache.set("videos?id=a&part=snippet", {"items": []})
    now[0] += 2 * 86400
    assert client.get("videos", {"part": "snippet", "id": "a"}) is None  # périmé, pas de clé : rien


def test_ambiguous_aliases_are_search_only(cfg):
    from parallax_pipeline.config import CandidateConfig
    cands = [
        CandidateConfig(id="edouard-philippe", name="Édouard Philippe", party="Horizons", partyShort="HOR",
                        status="declared", aliases=["Philippe", "Edouard Philippe"]),
        CandidateConfig(id="philippe-poutou", name="Philippe Poutou", party="NPA", partyShort="NPA",
                        status="declared", aliases=["Poutou"]),
        CandidateConfig(id="marine-le-pen", name="Marine Le Pen", party="Rassemblement national", partyShort="RN",
                        status="declared", aliases=["Le Pen", "MLP"]),
        CandidateConfig(id="francois-hollande", name="François Hollande", party="Parti socialiste",
                        partyShort="PS", status="potential", aliases=["Hollande", "Francois Hollande"]),
    ]
    demoted = compute_attribution(cands)
    by = {c.id: c for c in cands}
    assert by["edouard-philippe"].attribution_names == ["Édouard Philippe"]
    assert by["philippe-poutou"].attribution_names == ["Philippe Poutou", "Poutou"]
    assert by["marine-le-pen"].attribution_names == ["Marine Le Pen"]
    assert by["francois-hollande"].attribution_names == ["François Hollande"]
    assert "Philippe" in by["edouard-philippe"].search_names  # toujours transmis au modèle
    assert any("Philippe" in d for d in demoted) and any("MLP" in d for d in demoted)
    # La configuration réelle se charge et chaque candidat garde au moins son nom complet.
    assert all(c.attribution_names and c.attribution_names[0] == c.name for c in cfg.candidates)


def test_uploads_playlist_id():
    assert uploads_playlist_id("UCabc") == "UUabc"


@respx.mock
def test_wrong_channel_id_falls_back_to_handle_or_is_skipped(cfg, tmp_path):
    """Un youtubeChannelId erroné (playlist « uploads » en 404) ne fait pas échouer le passage :
    la chaîne est résolue depuis son /@handle, sinon ignorée avec un avertissement."""
    cfg.media.media[0].youtubeChannelId = "UCbadmediabadmediabadmed"  # @radiotest -> UCmmm…
    alain = next(c for c in cfg.candidates if c.id == "alain-durand")
    alain.youtubeChannelId = "UCbadalainbadalainbadala"  # @alain-durand : introuvable

    def handler(request: httpx.Request) -> httpx.Response:
        endpoint = request.url.path.rsplit("/", 1)[-1]
        p = request.url.params
        if endpoint == "playlistItems" and "bad" in p["playlistId"]:
            return httpx.Response(404, json={"error": {"code": 404, "message": "playlist not found"}})
        if endpoint == "channels":
            ids = {"@radiotest": "UCmmmmmmmmmmmmmmmmmmmmmm"}
            cid = ids.get(p["forHandle"])
            return httpx.Response(200, json={"items": [{"id": cid}] if cid else []})
        return _handler(request)

    respx.get(url__startswith=API_BASE).mock(side_effect=handler)
    res = discover(cfg, YouTubeClient(api_key="test-key", cache=DiskCache(tmp_path, "yt")), date(2026, 11, 16))
    by_id = {v.id: v for v in res.videos}
    assert by_id["medDebat001"].sourceName == "Radio Test"  # média retrouvé via le handle
    assert "offAlain001" not in by_id  # chaîne officielle introuvable : ignorée
    assert "offZoe00001" in by_id
    assert any("Radio Test" in w and "UCmmmmmmmmmmmmmmmmmmmmmm" in w for w in res.warnings)
    assert any("Alain Durand" in w and "ignorée" in w for w in res.warnings)
