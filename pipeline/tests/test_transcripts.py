from types import SimpleNamespace

from parallax_pipeline.transcripts import TranscriptFetcher, cues_text, normalize_cues, parse_json3
from parallax_pipeline.util import DiskCache


def test_normalize_cues_mixed_inputs():
    raw = [
        {"start": 5.0, "duration": 3.0, "text": "deuxième &amp; <i>ligne</i>"},
        SimpleNamespace(start=0.0, duration=50.0, text="première   ligne"),  # chevauche -> bornée
        {"start": 9.0, "duration": 2.0, "text": "[Musique]"},  # bruit -> supprimé
        {"start": None, "duration": 1, "text": "sans début"},
        {"start": 12.0, "duration": 0, "text": "dernière"},
    ]
    cues = normalize_cues(raw)
    assert [c.text for c in cues] == ["première ligne", "deuxième & ligne", "dernière"]
    assert cues[0].duration == 5.0
    assert cues[-1].duration == 2.0
    assert cues_text(cues, 4, 9) == "première ligne deuxième & ligne"


def test_parse_json3():
    data = {"events": [
        {"tStartMs": 1000, "dDurationMs": 2500, "segs": [{"utf8": "bonjour "}, {"utf8": "à tous"}]},
        {"tStartMs": 4000, "aAppend": 1},
        {"tStartMs": 5000, "dDurationMs": 1000, "segs": [{"utf8": "\n"}]},
    ]}
    cues = normalize_cues(parse_json3(data))
    assert len(cues) == 1 and cues[0].start == 1.0 and cues[0].text == "bonjour à tous"


def test_fetcher_dry_run_uses_cache_only(tmp_path):
    cache = DiskCache(tmp_path, "transcripts")
    f = TranscriptFetcher(cache, ["fr"], dry_run=True)
    assert f.get("AbCdEfGhIjK") == (None, "dry-run")
    cache.set("AbCdEfGhIjK|fr", {"status": "api", "cues": [{"start": 0, "duration": 2, "text": "salut"}]})
    cues, status = f.get("AbCdEfGhIjK")
    assert status == "cache" and cues[0].text == "salut"


def _scripted_fetcher(tmp_path, outcomes, **kw):
    """Fetcher dont les appels réseau suivent ``outcomes`` (id -> "ok" | "blocked")."""
    sleeps: list[float] = []
    f = TranscriptFetcher(DiskCache(tmp_path, "transcripts"), ["fr"], sleep=sleeps.append, **kw)
    calls: list[str] = []

    def fake_api(video_id):
        calls.append(video_id)
        if outcomes[video_id] == "ok":
            return normalize_cues([{"start": 0, "duration": 2, "text": "salut"}]), "api"
        return None, "blocked"

    f._fetch_api = fake_api
    f._fetch_ytdlp = lambda video_id: (None, "blocked")
    return f, calls, sleeps


def test_fetcher_pauses_between_network_fetches_only(tmp_path):
    f, calls, sleeps = _scripted_fetcher(tmp_path, {"a": "ok", "b": "ok", "c": "ok"}, delay_seconds=5)
    for vid in ("a", "b", "a", "c"):  # « a » la 2e fois : cache, pas de pause
        f.get(vid)
    assert calls == ["a", "b", "c"]
    assert sleeps == [5, 5]  # pas de pause avant la toute première requête


def test_fetcher_halts_after_consecutive_blocks(tmp_path):
    outcomes = {"a": "blocked", "b": "ok", "c": "blocked", "d": "blocked", "e": "blocked", "f": "ok"}
    f, calls, _ = _scripted_fetcher(tmp_path, outcomes, max_consecutive_blocks=3)
    statuses = [f.get(vid)[1] for vid in "abcdef"]
    assert calls == ["a", "b", "c", "d", "e"]  # un succès remet le compteur à zéro ; « f » non tenté
    assert statuses[-1] == "blocked" and f.halted and f.skipped == 1 and f.blocked == 4
