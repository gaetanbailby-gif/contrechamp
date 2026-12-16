"""Données de travail échangées entre les étapes (fichiers ``out/work/*.json``)."""

from __future__ import annotations

from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

from .util import read_json, write_json


class Video(BaseModel):
    """Vidéo YouTube retenue à l'étape de découverte."""

    id: str
    title: str
    channelId: str
    channelTitle: str
    publishedAt: str
    durationSec: float
    description: str = ""
    #: "official" : chaîne officielle d'un candidat ; "media" : chaîne de la liste médias.
    origin: Literal["official", "media"]
    #: Nom affiché de la source (nom du média de media.yaml, ou de la chaîne).
    sourceName: str
    #: Candidats concernés (ordre alphabétique des identifiants).
    candidateIds: list[str] = Field(default_factory=list)
    isShort: bool = False


class Cue(BaseModel):
    start: float
    duration: float
    text: str

    @property
    def end(self) -> float:
        return self.start + self.duration


class Segment(BaseModel):
    """Idée exprimée par UN candidat dans un passage d'une vidéo."""

    id: str
    videoId: str
    candidateId: str
    start: float
    end: float
    summary: str
    quote: str
    themeId: str
    question: str
    stance: str
    keywords: list[str] = Field(default_factory=list)
    #: "segment" (extraction directe) ou "fill" (recherche de contrechamp).
    via: Literal["segment", "fill"] = "segment"


class PositionDraft(BaseModel):
    candidateId: str
    stance: str
    segmentIds: list[str]


class TopicDraft(BaseModel):
    id: str
    themeId: str
    question: str
    context: str | None = None
    keywords: list[str] = Field(default_factory=list)
    positions: list[PositionDraft] = Field(default_factory=list)


class AuditChange(BaseModel):
    itemId: str
    field: str
    before: str
    after: str
    reason: str


class WorkState(BaseModel):
    """Résultat cumulé des étapes, persisté entre les sous-commandes."""

    videos: list[Video] = Field(default_factory=list)
    segments: list[Segment] = Field(default_factory=list)
    topics: list[TopicDraft] = Field(default_factory=list)
    audit: list[AuditChange] = Field(default_factory=list)
    audited: bool = False
    warnings: list[str] = Field(default_factory=list)
    transcriptStatus: dict[str, str] = Field(default_factory=dict)
    youtubeQuotaUsed: int = 0
    #: Graine des rotations équitables de ce passage (date de début de fenêtre).
    runSeed: str = ""
    #: Ordre de traitement des candidats à la découverte (rotation).
    discoveryOrder: list[str] = Field(default_factory=list)
    #: Découverte interrompue faute de quota (passage dégradé).
    discoveryDegraded: bool = False
    #: Textes que l'audit n'a pas pu relire (erreur d'API, refus, réponse tronquée).
    auditFailed: list[str] = Field(default_factory=list)


def load_state(work_dir: Path) -> WorkState:
    data = read_json(work_dir / "state.json", default=None)
    if not data:
        return WorkState()
    return WorkState.model_validate(data)


def save_state(work_dir: Path, state: WorkState) -> None:
    write_json(work_dir / "state.json", state.model_dump(mode="json"))
