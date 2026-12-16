from contrechamp_pipeline.config import PIPELINE_DIR, Paths, REPO_ROOT, load_candidates, load_config, load_media


def test_fixture_config_loads(cfg):
    assert [c.id for c in cfg.candidates] == ["alain-durand", "paul-ancien", "zoe-martin"]  # alphabétique
    assert cfg.settings.max_videos_per_candidate == 2
    assert cfg.settings.model == "claude-opus-5-5"
    assert cfg.settings.effort == "medium"
    assert "retraites" in cfg.theme_ids
    assert cfg.media.updated == "2026-12-01"  # date YAML convertie en texte
    assert len(cfg.manual_clips) == 5
    assert cfg.manual_clips[0].publishedAt == "2026-12-10"
    assert cfg.reviews["youtube-abcdefghijk-90"].verified is True


def test_search_names_dedup(cfg):
    zoe = cfg.candidate_by_id["zoe-martin"]
    assert zoe.search_names == ["Zoé Martin", "Martin"]


def test_real_config_files_parse():
    cands = load_candidates(PIPELINE_DIR / "config" / "candidates.yaml")
    assert len(cands.candidates) > 0
    ids = [c.id for c in cands.candidates]
    assert ids == sorted(ids)
    media = load_media(PIPELINE_DIR / "config" / "media.yaml")
    assert len(media.media) > 0
    full = load_config(Paths(root=REPO_ROOT))
    assert full.settings.lookback_days == 30


def test_example_files_parse():
    assert load_candidates(PIPELINE_DIR / "config" / "candidates.example.yaml").candidates[0].id == "camille-exemple"
    assert load_media(PIPELINE_DIR / "config" / "media.example.yaml").media[0].name == "Média Exemple"
