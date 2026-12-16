from types import SimpleNamespace

from contrechamp_pipeline.transcripts import TranscriptFetcher, cues_text, normalize_cues, parse_json3
from contrechamp_pipeline.util import DiskCache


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
