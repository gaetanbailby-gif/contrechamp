import json

from jsonschema import Draft202012Validator

from contrechamp_pipeline.cli import main
from contrechamp_pipeline.config import REPO_ROOT
from contrechamp_pipeline.report import compute_balance

from .conftest import FIXTURES


def _args(tmp_path, *extra):
    return ["run", "--manual-only", "--config-dir", str(FIXTURES / "config"), "--out", str(tmp_path / "content.json"),
            "--report", str(tmp_path / "report.md"), "--out-dir", str(tmp_path / "out"),
            "--cache-dir", str(tmp_path / "cache"), "--fresh", *extra]


def test_manual_only_end_to_end_without_keys(tmp_path, monkeypatch):
    for var in ("ANTHROPIC_API_KEY", "YOUTUBE_API_KEY", "META_OEMBED_TOKEN"):
        monkeypatch.delenv(var, raising=False)
    public = REPO_ROOT / "public" / "content.json"
    before = public.read_bytes() if public.exists() else None
    assert main(_args(tmp_path, "--no-oembed")) == 0
    content = json.loads((tmp_path / "content.json").read_text(encoding="utf-8"))
    schema = json.loads((REPO_ROOT / "shared" / "content.schema.json").read_text(encoding="utf-8"))
    assert list(Draft202012Validator(schema).iter_errors(content)) == []
    assert len(content["topics"]) == 2
    report = (tmp_path / "report.md").read_text(encoding="utf-8")
    assert "Équilibre par candidat" in report and "manual-only" in report
    assert "Extraits manuels écartés" in report
    # Ne touche jamais public/content.json quand --out est donné.
    assert (public.read_bytes() if public.exists() else None) == before


def test_unknown_candidate_option_fails(tmp_path):
    assert main(_args(tmp_path, "--candidates", "personne")) == 2


def test_discover_without_key_fails_cleanly(tmp_path, monkeypatch):
    monkeypatch.delenv("YOUTUBE_API_KEY", raising=False)
    args = ["discover", "--config-dir", str(FIXTURES / "config"), "--out-dir", str(tmp_path / "out"),
            "--cache-dir", str(tmp_path / "cache")]
    assert main(args) == 2


def test_balance_report():
    content = {"candidates": [
        {"id": "b", "name": "Béa", "status": "declared"}, {"id": "a", "name": "Zed", "status": "declared"},
        {"id": "c", "name": "Ali", "status": "withdrawn"}],
        "topics": [
            {"id": "t1", "positions": [
                {"candidateId": "a", "clips": [{"durationSec": 60, "verified": True}, {"start": 10, "end": 40, "verified": False}]},
                {"candidateId": "b", "clips": [{"durationSec": 30, "verified": False}]}]},
            {"id": "t2", "positions": [{"candidateId": "a", "clips": [{"verified": False}]}]},
            {"id": "t3", "positions": [{"candidateId": "a", "clips": [{"durationSec": 20, "verified": False}]}]},
        ]}
    rows, warnings = compute_balance(content)
    assert [r.name for r in rows] == ["Ali", "Béa", "Zed"]
    zed = rows[2]
    assert (zed.topics, zed.clips, zed.seconds, zed.verified) == (3, 4, 110, 1)
    assert zed.verified_share == 0.25
    assert any("Béa" in w and "moins de 50 %" in w for w in warnings)
    assert not any("Ali" in w for w in warnings)  # retiré : pas d'avertissement
    assert any("Écart de couverture" in w for w in warnings)


def test_empty_result_does_not_overwrite_public(tmp_path, monkeypatch):
    import contrechamp_pipeline.config as config_mod
    root = tmp_path / "repo"
    (root / "shared").mkdir(parents=True)
    for f in ("themes.json", "content.schema.json"):
        (root / "shared" / f).write_bytes((REPO_ROOT / "shared" / f).read_bytes())
    cfg_dir = tmp_path / "cfg"
    cfg_dir.mkdir()
    (cfg_dir / "candidates.yaml").write_bytes((FIXTURES / "config" / "candidates.yaml").read_bytes())
    args = ["run", "--manual-only", "--root", str(root), "--config-dir", str(cfg_dir),
            "--out-dir", str(tmp_path / "out"), "--cache-dir", str(tmp_path / "cache"), "--no-oembed"]
    assert main(args) == 0
    assert not (root / "public" / "content.json").exists()
    assert (tmp_path / "out" / "report.md").exists()
    assert main([*args, "--allow-empty"]) == 0
    assert (root / "public" / "content.json").exists()
    assert config_mod.REPO_ROOT == REPO_ROOT
