import pytest

from contrechamp_pipeline.urls import parse_video_url
from contrechamp_pipeline.util import parse_iso_duration, parse_timestamp, slugify, contains_name


@pytest.mark.parametrize("url,platform,vid,aspect,start", [
    ("https://www.youtube.com/watch?v=AbCdEfGhIjK", "youtube", "AbCdEfGhIjK", "16:9", None),
    ("https://youtu.be/AbCdEfGhIjK?t=1m30s", "youtube", "AbCdEfGhIjK", "16:9", 90),
    ("https://m.youtube.com/watch?v=AbCdEfGhIjK&start=42", "youtube", "AbCdEfGhIjK", "16:9", 42),
    ("https://www.youtube.com/shorts/AbCdEfGhIjK", "youtube", "AbCdEfGhIjK", "9:16", None),
    ("https://www.youtube.com/live/AbCdEfGhIjK", "youtube", "AbCdEfGhIjK", "16:9", None),
    ("https://www.youtube.com/embed/AbCdEfGhIjK", "youtube", "AbCdEfGhIjK", "16:9", None),
    ("https://www.tiktok.com/@compte/video/7400000000000000001?lang=fr", "tiktok", "7400000000000000001", "9:16", None),
    ("https://vm.tiktok.com/ZMabc123/", "tiktok", None, "9:16", None),
    ("https://www.instagram.com/reel/CxYz123AbC/", "instagram", "CxYz123AbC", "9:16", None),
    ("https://www.instagram.com/reels/CxYz123AbC", "instagram", "CxYz123AbC", "9:16", None),
    ("https://www.instagram.com/p/CxYz123AbC/", "instagram", "CxYz123AbC", None, None),
    ("https://www.facebook.com/page/videos/123456789/", "facebook", "123456789", None, None),
    ("https://www.facebook.com/reel/987654321", "facebook", "987654321", "9:16", None),
    ("https://www.facebook.com/watch/?v=555", "facebook", "555", None, None),
    ("https://fb.watch/abcDEF/", "facebook", None, None, None),
    ("https://cdn.example.org/clip.mp4", "video", None, None, None),
])
def test_parse_video_url(url, platform, vid, aspect, start):
    p = parse_video_url(url)
    assert p is not None
    assert (p.platform, p.videoId, p.aspect, p.start) == (platform, vid, aspect, start)
    assert p.url.startswith("https://")


@pytest.mark.parametrize("url", ["", "https://example.org/page", "https://www.youtube.com/watch?v=short", "https://www.instagram.com/compte/"])
def test_parse_video_url_rejects(url):
    assert parse_video_url(url) is None


def test_parse_timestamp():
    assert parse_timestamp("1:24") == 84
    assert parse_timestamp("1:02:05") == 3725
    assert parse_timestamp("90") == 90
    assert parse_timestamp(12) == 12
    assert parse_timestamp("1m30s") == 90
    assert parse_timestamp("abc") is None
    assert parse_timestamp(None) is None


def test_iso_duration_and_slug():
    assert parse_iso_duration("PT1H2M3S") == 3723
    assert parse_iso_duration("PT45S") == 45
    assert parse_iso_duration("P0D") == 0
    assert parse_iso_duration("xx") is None
    assert slugify("Quel âge légal de départ à la retraite ?") == "quel-age-legal-de-depart-a-la-retraite"
    assert contains_name("Selon Zoé Martin, il faut…", ["Zoe Martin"])
    assert not contains_name("Martinique", ["Martin"])
