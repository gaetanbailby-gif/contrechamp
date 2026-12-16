"""Chargement de la configuration du pipeline.

Fichiers lus (tous en YAML sauf les fichiers partagés en JSON) :

- ``config/candidates.yaml``   : candidats (format ARCHITECTURE §8) ;
- ``config/media.yaml``        : liste fixe et équilibrée de chaînes médias ;
- ``config/settings.yaml``     : réglages (fenêtre, quotas, modèle…) ; facultatif ;
- ``config/manual_clips.yaml`` : extraits ajoutés à la main (TikTok, Instagram…) ; facultatif ;
- ``config/reviews.yaml``      : relectures humaines (clip id -> verified…) ; facultatif ;
- ``shared/themes.json``       : taxonomie des thèmes (partagée avec l'app) ;
- ``shared/content.schema.json`` : schéma du fichier produit.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, field_validator

PIPELINE_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = PIPELINE_DIR.parent

CandidateStatus = Literal["official", "declared", "potential", "withdrawn"]
SourceType = Literal["official", "interview", "debate", "speech", "program", "other"]
AspectRatio = Literal["9:16", "16:9", "1:1", "4:5"]

SLUG_RE = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"


class ConfigError(Exception):
    """Erreur de configuration (fichier manquant ou invalide)."""


# ---------------------------------------------------------------------------
# Modèles
# ---------------------------------------------------------------------------


class Socials(BaseModel):
    model_config = ConfigDict(extra="ignore")
    youtube: str | None = None
    tiktok: str | None = None
    instagram: str | None = None
    facebook: str | None = None
    x: str | None = None


class CandidateConfig(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(pattern=SLUG_RE)
    name: str = Field(min_length=1)
    party: str = Field(min_length=1)
    partyShort: str = Field(min_length=1)
    status: CandidateStatus
    website: str | None = None
    socials: Socials = Field(default_factory=Socials)
    youtubeChannelId: str | None = None
    aliases: list[str] = Field(default_factory=list)
    sources: list[str] = Field(default_factory=list)

    @property
    def search_names(self) -> list[str]:
        """Nom complet puis variantes (pour la recherche et l'attribution)."""
        names = [self.name, *self.aliases]
        seen: set[str] = set()
        out: list[str] = []
        for n in names:
            key = n.strip().lower()
            if key and key not in seen:
                seen.add(key)
                out.append(n.strip())
        return out


class CandidatesFile(BaseModel):
    model_config = ConfigDict(extra="ignore")
    updated: str | None = None
    notice: str | None = None
    candidates: list[CandidateConfig]

    @field_validator("updated", mode="before")
    @classmethod
    def _date_to_str(cls, v: Any) -> Any:
        return v.isoformat() if isinstance(v, date) else v


class MediaConfig(BaseModel):
    model_config = ConfigDict(extra="ignore")
    name: str
    kind: str = "private"
    youtube: str
    youtubeChannelId: str | None = None
    note: str | None = None


class MediaFile(BaseModel):
    model_config = ConfigDict(extra="ignore")
    updated: str | None = None
    notice: str | None = None
    media: list[MediaConfig] = Field(default_factory=list)

    @field_validator("updated", mode="before")
    @classmethod
    def _date_to_str(cls, v: Any) -> Any:
        return v.isoformat() if isinstance(v, date) else v


class Theme(BaseModel):
    id: str = Field(pattern=SLUG_RE)
    label: str


class Settings(BaseModel):
    """Réglages du pipeline (``config/settings.yaml``). Valeurs par défaut sûres."""

    model_config = ConfigDict(extra="ignore")

    # Découverte (identique pour tous les candidats)
    lookback_days: int = 30
    max_videos_per_candidate: int = 8
    max_official_per_candidate: int = 4
    max_media_per_candidate: int = 4
    #: "global" : une recherche YouTube par candidat (toutes chaînes), filtrée sur la
    #: liste de médias (≈100 unités de quota par page et par candidat).
    #: "per_channel" : une recherche par (média, candidat) — beaucoup plus coûteux.
    media_search_mode: Literal["global", "per_channel"] = "global"
    global_search_pages: int = 2
    max_results_per_media_search: int = 3
    discover_statuses: list[CandidateStatus] = ["official", "declared", "potential"]
    min_video_seconds: int = 20
    max_video_seconds: int = 4 * 3600
    youtube_quota_budget: int = 9000

    # Transcriptions
    languages: list[str] = Field(default_factory=lambda: ["fr"])

    # Segmentation
    max_segments_per_video: int = 6
    min_segment_seconds: int = 20
    max_segment_seconds: int = 150
    chunk_seconds: int = 1200
    chunk_overlap_seconds: int = 120
    quote_match_threshold: float = 0.75

    # Rapprochement / contrechamps
    max_clips_per_position: int = 3
    fill_enabled: bool = True
    fill_max_windows: int = 3
    fill_window_seconds: int = 150
    fill_min_keyword_hits: int = 2
    fill_max_calls: int = 300

    # Audit
    audit_batch_size: int = 60

    # Claude API
    model: str = "claude-opus-5-5"
    effort: Literal["low", "medium", "high", "xhigh", "max"] = "medium"
    max_tokens: int = 16000
    server_side_fallbacks: bool = True
    concurrency: int = 4

    # Construction
    keep_previous: bool = True
    oembed: bool = True
    title: str = "Présidentielle 2027"


class ManualClip(BaseModel):
    """Extrait ajouté à la main (curation humaine)."""

    model_config = ConfigDict(extra="ignore")
    #: Identifiant de clip facultatif (sinon dérivé de la plateforme, de l'ID et du début).
    id: str | None = None
    url: str
    candidate: str
    topic_id: str | None = None
    topic_hint: str | None = None
    theme: str | None = None
    start: float | str | None = None
    end: float | str | None = None
    summary: str
    stance: str | None = None
    quote: str | None = None
    text: str | None = None
    sourceName: str | None = None
    sourceTitle: str | None = None
    sourceType: SourceType = "official"
    publishedAt: str
    verified: bool = False
    aspect: AspectRatio | None = None
    thumbnail: str | None = None
    keywords: list[str] = Field(default_factory=list)
    context: str | None = None
    lang: str = "fr"

    @field_validator("publishedAt", mode="before")
    @classmethod
    def _date_to_str(cls, v: Any) -> Any:
        return v.isoformat() if isinstance(v, date) else v


class Review(BaseModel):
    """Relecture humaine d'un extrait (``config/reviews.yaml``)."""

    model_config = ConfigDict(extra="ignore")
    verified: bool = False
    #: true = retirer l'extrait (mauvaise attribution, hors sujet…)
    rejected: bool = False
    summary: str | None = None
    quote: str | None = None
    stance: str | None = None
    start: float | str | None = None
    end: float | str | None = None
    note: str | None = None


# ---------------------------------------------------------------------------
# Chargement
# ---------------------------------------------------------------------------


def _read_yaml(path: Path, required: bool = True) -> Any:
    if not path.exists():
        if required:
            raise ConfigError(f"Fichier de configuration introuvable : {path}")
        return None
    try:
        with path.open(encoding="utf-8") as fh:
            return yaml.safe_load(fh)
    except yaml.YAMLError as exc:  # pragma: no cover - message seulement
        raise ConfigError(f"YAML invalide dans {path} : {exc}") from exc


def load_candidates(path: Path) -> CandidatesFile:
    data = _read_yaml(path) or {}
    try:
        parsed = CandidatesFile.model_validate(data)
    except Exception as exc:
        raise ConfigError(f"{path} : {exc}") from exc
    ids = [c.id for c in parsed.candidates]
    dupes = {i for i in ids if ids.count(i) > 1}
    if dupes:
        raise ConfigError(f"{path} : identifiants de candidats en double : {sorted(dupes)}")
    # Équité : traitement toujours dans l'ordre alphabétique des identifiants.
    parsed.candidates.sort(key=lambda c: c.id)
    return parsed


def load_media(path: Path) -> MediaFile:
    data = _read_yaml(path, required=False) or {}
    try:
        return MediaFile.model_validate(data)
    except Exception as exc:
        raise ConfigError(f"{path} : {exc}") from exc


def load_themes(path: Path) -> list[Theme]:
    if not path.exists():
        raise ConfigError(f"Taxonomie des thèmes introuvable : {path}")
    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, dict):
        data = data.get("themes", [])
    return [Theme.model_validate(t) for t in data]


def load_settings(path: Path) -> Settings:
    data = _read_yaml(path, required=False) or {}
    return Settings.model_validate(data)


def load_manual_clips(path: Path) -> list[ManualClip]:
    data = _read_yaml(path, required=False) or {}
    items = data.get("clips", []) if isinstance(data, dict) else (data or [])
    return [ManualClip.model_validate(item) for item in items]


def load_reviews(path: Path) -> dict[str, Review]:
    data = _read_yaml(path, required=False) or {}
    items = data.get("reviews", data) if isinstance(data, dict) else {}
    return {str(k): Review.model_validate(v or {}) for k, v in (items or {}).items()}


@dataclass
class Paths:
    root: Path = REPO_ROOT
    config_dir: Path = PIPELINE_DIR / "config"
    cache_dir: Path = PIPELINE_DIR / ".cache"
    out_dir: Path = PIPELINE_DIR / "out"
    content_out: Path | None = None
    previous: Path | None = None

    @property
    def themes(self) -> Path:
        return self.root / "shared" / "themes.json"

    @property
    def schema(self) -> Path:
        return self.root / "shared" / "content.schema.json"

    @property
    def public_content(self) -> Path:
        return self.root / "public" / "content.json"

    @property
    def work_dir(self) -> Path:
        return self.out_dir / "work"

    @property
    def report(self) -> Path:
        return self.out_dir / "report.md"


@dataclass
class Config:
    paths: Paths
    settings: Settings
    candidates_file: CandidatesFile
    media: MediaFile
    themes: list[Theme]
    manual_clips: list[ManualClip] = field(default_factory=list)
    reviews: dict[str, Review] = field(default_factory=dict)

    @property
    def candidates(self) -> list[CandidateConfig]:
        return self.candidates_file.candidates

    @property
    def candidate_by_id(self) -> dict[str, CandidateConfig]:
        return {c.id: c for c in self.candidates}

    @property
    def theme_ids(self) -> set[str]:
        return {t.id for t in self.themes}


def load_config(paths: Paths | None = None) -> Config:
    paths = paths or Paths()
    env_root = os.environ.get("CONTRECHAMP_ROOT")
    if env_root and paths.root == REPO_ROOT:
        paths.root = Path(env_root)
    cfg_dir = paths.config_dir
    return Config(
        paths=paths,
        settings=load_settings(cfg_dir / "settings.yaml"),
        candidates_file=load_candidates(cfg_dir / "candidates.yaml"),
        media=load_media(cfg_dir / "media.yaml"),
        themes=load_themes(paths.themes),
        manual_clips=load_manual_clips(cfg_dir / "manual_clips.yaml"),
        reviews=load_reviews(cfg_dir / "reviews.yaml"),
    )
