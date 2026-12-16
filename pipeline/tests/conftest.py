from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
from typing import Any, Callable

import pytest

from contrechamp_pipeline.config import REPO_ROOT, Paths, load_config
from contrechamp_pipeline.llm import ClaudeClient, UsageLog
from contrechamp_pipeline.models import Cue
from contrechamp_pipeline.util import DiskCache

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def paths(tmp_path: Path) -> Paths:
    return Paths(root=REPO_ROOT, config_dir=FIXTURES / "config", cache_dir=tmp_path / "cache",
                 out_dir=tmp_path / "out")


@pytest.fixture
def cfg(paths: Paths):
    return load_config(paths)


def make_response(parsed: Any = None, stop_reason: str = "end_turn", text: str | None = None,
                  **extra: Any) -> SimpleNamespace:
    """Réponse brute de ``messages.create`` : le JSON est dans un bloc texte."""
    usage = SimpleNamespace(input_tokens=1000, output_tokens=200, cache_read_input_tokens=800,
                            cache_creation_input_tokens=0)
    if text is None and parsed is not None:
        text = parsed.model_dump_json()
    content = [SimpleNamespace(type="text", text=text)] if text is not None else []
    return SimpleNamespace(stop_reason=stop_reason, usage=usage, content=content,
                           stop_details=extra.get("stop_details"))


class FakeMessages:
    def __init__(self, handler: Callable[[dict[str, Any]], SimpleNamespace]):
        self.handler = handler
        self.calls: list[dict[str, Any]] = []

    def create(self, **kwargs: Any) -> SimpleNamespace:
        self.calls.append(kwargs)
        return self.handler(kwargs)

    def parse(self, **kwargs: Any) -> SimpleNamespace:  # pragma: no cover - ne doit plus servir
        raise AssertionError("messages.parse ne doit pas être utilisé (validation avant stop_reason)")


class FakeAnthropic:
    """Remplace ``anthropic.Anthropic`` : aucun appel réseau."""

    def __init__(self, handler: Callable[[dict[str, Any]], SimpleNamespace]):
        self.messages = FakeMessages(handler)
        self.beta = SimpleNamespace(messages=self.messages)


@pytest.fixture
def make_llm(cfg, tmp_path: Path):
    def _make(handler: Callable[[dict[str, Any]], SimpleNamespace]) -> tuple[ClaudeClient, FakeAnthropic]:
        fake = FakeAnthropic(handler)
        llm = ClaudeClient(cfg.settings, DiskCache(tmp_path / "cache", "claude"), UsageLog(), client=fake)
        return llm, fake
    return _make


def cues_from_text(lines: list[str], step: float = 10.0) -> list[Cue]:
    return [Cue(start=i * step, duration=step, text=t) for i, t in enumerate(lines)]
