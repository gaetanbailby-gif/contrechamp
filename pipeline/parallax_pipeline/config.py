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
from pydantic import BaseModel, ConfigDict, Field, PrivateAttr, field_validator

from .util import normalize_text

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
    #: Variantes utiles au modèle de langue mais trop ambiguës pour attribuer une
    #: vidéo (prénom courant, nom commun…). Les alias ambigus de ``aliases`` y sont
    #: ajoutés automatiquement au chargement (voir ``compute_attribution``).
    search_only_aliases: list[str] = Field(default_factory=list)
    sources: list[str] = Field(default_factory=list)

    _attribution: list[str] | None = PrivateAttr(default=None)

    @property
    def attribution_names(self) -> list[str]:
        """Nom complet + variantes NON ambiguës : seules utilisées pour attribuer une
        vidéo à ce candidat (découverte, invités multiples, contrôle des positions)."""
        return list(self._attribution) if self._attribution is not None else [self.name]

    @property
    def full_names(self) -> list[str]:
        """Nom complet + variantes non ambiguës d'au moins deux mots."""
        return [n for n in self.attribution_names if n == self.name or len(normalize_text(n).split()) >= 2]

    @property
    def search_names(self) -> list[str]:
        """Nom complet puis variantes (pour la recherche et l'attribution)."""
        names = [self.name, *self.aliases, *self.search_only_aliases]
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
    #: Alias écartés de l'attribution (renseigné au chargement, pour le rapport).
    demoted_aliases: list[str] = Field(default_factory=list, exclude=True)

    @field_validator("updated", mode="before")
    @classmethod
    def _date_to_str(cls, v: Any) -> Any:
        return v.isoformat() if isinstance(v, date) else v


#: Mots trop courants pour attribuer seuls une vidéo à un candidat : prénoms
#: fréquents, noms communs ou de lieux, noms de famille partagés par plusieurs
#: personnalités politiques. (Forme normalisée : minuscules, sans accents.)
AMBIGUOUS_ALIAS_WORDS = frozenset({
    # prénoms fréquents
    "alain", "alexandre", "anne", "antoine", "bernard", "bertrand", "bruno", "catherine", "christian",
    "christophe", "claude", "daniel", "david", "dominique", "edouard", "emmanuel", "eric", "fabien",
    "florian", "francis", "francois", "gabriel", "gerald", "gilles", "henri", "jacques", "jean",
    "jordan", "julien", "laurent", "louis", "manuel", "marc", "marie", "marine", "martin", "michel",
    "nathalie", "nicolas", "olivier", "pascal", "patrick", "paul", "philippe", "pierre", "raphael",
    "robert", "thomas", "valerie", "xavier", "yves",
    # noms communs / lieux / noms partagés
    "hollande", "le pen", "lepen", "france", "republique", "president", "presidente",
})


def _is_acronym(alias: str) -> bool:
    letters = [ch for ch in alias if ch.isalpha()]
    return bool(letters) and alias.strip().isupper() and len(alias.strip()) <= 6


def compute_attribution(candidates: list[CandidateConfig]) -> list[str]:
    """Sépare, pour chaque candidat, les variantes d'attribution des variantes de
    recherche seule. Renvoie la liste des alias écartés de l'attribution (rapport).

    Une variante est écartée si c'est un sigle (MLP, JLM, NDA…), un mot de
    ``AMBIGUOUS_ALIAS_WORDS``, ou un mot isolé présent dans le nom ou les variantes
    d'un AUTRE candidat (« Philippe » : Édouard Philippe / Philippe Poutou)."""
    tokens_by_cand: dict[str, set[str]] = {}
    for c in candidates:
        toks: set[str] = set()
        for n in (c.name, *c.aliases):
            toks |= set(normalize_text(n).split())
        tokens_by_cand[c.id] = toks
    demoted: list[str] = []
    for c in candidates:
        others: set[str] = set().union(*(t for cid, t in tokens_by_cand.items() if cid != c.id)) if len(candidates) > 1 else set()
        explicit = {normalize_text(a) for a in c.search_only_aliases}
        keep = [c.name.strip()]
        for alias in c.aliases:
            a = alias.strip()
            n = normalize_text(a)
            if not n or n == normalize_text(c.name) or any(normalize_text(k) == n for k in keep):
                continue
            words = n.split()
            reason = None
            if n in explicit:
                reason = "déclaré « search_only_aliases »"
            elif _is_acronym(a):
                reason = "sigle"
            elif n in AMBIGUOUS_ALIAS_WORDS:
                reason = "mot courant ou nom partagé"
            elif len(words) == 1 and n in others:
                reason = "mot présent dans le nom d'un autre candidat"
            if reason:
                demoted.append(f"{c.id} : « {a} » ({reason})")
            else:
                keep.append(a)
        c._attribution = keep
    return demoted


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
    #: "uploads" (défaut) : on parcourt les mises en ligne de CHAQUE chaîne média
    #: jusqu'au début de la fenêtre (≈1 unité de quota par page de 50 vidéos), puis
    #: chaque candidat retient les vidéos qui le nomment. Profondeur identique pour
    #: tous, indépendante de la notoriété.
    #: "per_channel" : repli explicite, une recherche par (média, candidat) — très coûteux.
    #: (L'ancienne valeur "global" est lue comme "uploads" : la recherche globale
    #: favorisait les candidats peu cités en ligne.)
    media_search_mode: Literal["uploads", "per_channel"] = "uploads"
    media_uploads_max_pages: int = 60
    official_uploads_max_pages: int = 4
    max_results_per_media_search: int = 3
    discover_statuses: list[CandidateStatus] = ["official", "declared", "potential"]
    min_video_seconds: int = 20
    max_video_seconds: int = 4 * 3600
    youtube_quota_budget: int = 9000
    #: Durée de validité du cache disque des réponses YouTube (heures).
    youtube_list_cache_hours: float = 12      # playlistItems, search
    youtube_videos_cache_hours: float = 24    # videos (statut, intégrable…)

    # Transcriptions
    languages: list[str] = Field(default_factory=lambda: ["fr"])
    #: « Pas de transcription » (pas encore générée ?) : nouvel essai après ce délai.
    transcript_retry_hours: float = 24
    #: Pause (secondes) entre deux téléchargements de transcription (anti-HTTP 429).
    transcript_delay_seconds: float = 5
    #: Arrêt des téléchargements après N blocages consécutifs (0 = jamais).
    transcript_max_consecutive_blocks: int = 3

    # Segmentation
    max_segments_per_video: int = 6
    min_segment_seconds: int = 20
    max_segment_seconds: int = 150
    chunk_seconds: int = 1200
    chunk_overlap_seconds: int = 120
    quote_match_threshold: float = 0.75
    #: Plafond de morceaux analysés par (vidéo, candidat) : ~1 h 50 avec 1200/120 s.
    max_chunks_per_video: int = 6

    # Rapprochement / parallaxs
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
    #: Plafonds de dépense par passage (appels hors cache disque). Atteints : arrêt
    #: (code de sortie 6), rien n'est publié ; la relance reprend grâce au cache.
    max_llm_calls: int = 2000
    max_cost_usd: float = 150.0
    #: Au-delà de ce nombre d'erreurs d'API, le passage est considéré comme dégradé
    #: (code de sortie 7, rien n'est publié).
    max_llm_errors: int = 25

    # Construction
    keep_previous: bool = True
    oembed: bool = True
    title: str = "Présidentielle 2027"

    @field_validator("media_search_mode", mode="before")
    @classmethod
    def _legacy_mode(cls, v: Any) -> Any:
        return "uploads" if v == "global" else v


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
    # Ordre de référence : alphabétique des identifiants (les étapes soumises à un
    # plafond font tourner le point de départ à chaque passage).
    parsed.candidates.sort(key=lambda c: c.id)
    parsed.demoted_aliases = compute_attribution(parsed.candidates)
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
    env_root = os.environ.get("PARALLAX_ROOT")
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
