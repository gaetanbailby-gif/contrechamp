"""Transcriptions horodatées (français) des vidéos YouTube.

1. ``youtube-transcript-api`` (1.x : ``YouTubeTranscriptApi().fetch(id, languages=[...])``) ;
2. repli : sous-titres automatiques via ``yt-dlp`` s'il est installé.

YouTube bloque souvent ces requêtes depuis les IP de clouds (GitHub Actions…). Dans ce
cas : définir ``PARALLAX_TRANSCRIPT_PROXY`` (URL d'un proxy HTTP(S)) ou lancer
l'étape ``transcripts`` en local (le cache disque est ensuite réutilisé).
"""

from __future__ import annotations

import html
import json
import logging
import os
import re
import tempfile
import time
from pathlib import Path
from typing import Any, Callable, Iterable

from .models import Cue
from .util import DiskCache

log = logging.getLogger("parallax.transcripts")

PROXY_ENV = "PARALLAX_TRANSCRIPT_PROXY"

_NOISE = re.compile(r"\[(?:musique|music|applaudissements|applause|rires|laughter|inaudible)[^\]]*\]", re.I)


def normalize_cues(raw: Iterable[Any]) -> list[Cue]:
    """Normalise des entrées hétérogènes en ``[Cue(start, duration, text)]``.

    Accepte des dicts ``{start, duration, text}`` ou des objets ayant ces attributs
    (``FetchedTranscriptSnippet``). Supprime bruit ([Musique]…), balises HTML, entrées
    vides ; trie par début ; borne les durées pour éviter les chevauchements.
    """
    cues: list[Cue] = []
    for item in raw:
        if isinstance(item, dict):
            start, dur, text = item.get("start"), item.get("duration", 0), item.get("text", "")
        else:
            start, dur, text = getattr(item, "start", None), getattr(item, "duration", 0), getattr(item, "text", "")
        if start is None:
            continue
        text = html.unescape(str(text or ""))
        text = re.sub(r"<[^>]+>", "", text)
        text = _NOISE.sub("", text)
        text = re.sub(r"\s+", " ", text).strip()
        if not text:
            continue
        try:
            start_f, dur_f = max(float(start), 0.0), max(float(dur or 0), 0.0)
        except (TypeError, ValueError):
            continue
        cues.append(Cue(start=round(start_f, 3), duration=round(dur_f, 3), text=text))
    cues.sort(key=lambda c: c.start)
    for i in range(len(cues) - 1):
        nxt = cues[i + 1].start
        if cues[i].duration <= 0 or cues[i].start + cues[i].duration > nxt + 5:
            cues[i] = Cue(start=cues[i].start, duration=round(max(nxt - cues[i].start, 0.5), 3), text=cues[i].text)
    if cues and cues[-1].duration <= 0:
        cues[-1] = Cue(start=cues[-1].start, duration=2.0, text=cues[-1].text)
    return cues


def parse_json3(data: dict[str, Any]) -> list[dict[str, Any]]:
    """Format ``json3`` des sous-titres YouTube (yt-dlp) -> entrées brutes."""
    out = []
    for ev in data.get("events", []) or []:
        segs = ev.get("segs")
        if not segs or "tStartMs" not in ev:
            continue
        text = "".join(s.get("utf8", "") for s in segs).replace("\n", " ")
        out.append({"start": ev["tStartMs"] / 1000.0,
                    "duration": (ev.get("dDurationMs") or 0) / 1000.0, "text": text})
    return out


#: Absence définitive (sous-titres désactivés, vidéo indisponible…) : mise en cache durable.
FINAL_NONE = "none-final"
#: Pas de sous-titres pour l'instant (ex. sous-titres automatiques pas encore générés
#: pour une vidéo toute récente) : mise en cache courte, nouvel essai ensuite.
RETRY_NONE = "none"
#: Erreur passagère (réseau, HTTP 429/5xx, réponse illisible) : jamais mise en cache.
TRANSIENT = "error"


class TranscriptFetcher:
    def __init__(self, cache: DiskCache, languages: list[str], dry_run: bool = False,
                 proxy: str | None = None, retry_hours: float = 24.0,
                 delay_seconds: float = 0.0, max_consecutive_blocks: int = 0,
                 sleep: Callable[[float], None] = time.sleep):
        self.cache = cache
        self.languages = languages
        self.dry_run = dry_run
        self.proxy = proxy if proxy is not None else (os.environ.get(PROXY_ENV) or None)
        self.retry_hours = retry_hours
        self.blocked = 0
        self.errors = 0
        #: Pause entre deux téléchargements réels (pas entre lectures de cache) : YouTube
        #: bloque l'IP (HTTP 429) après une rafale de requêtes, même depuis une box.
        self.delay_seconds = max(delay_seconds, 0.0)
        #: Après autant de blocages consécutifs, on arrête d'interroger YouTube pour ce
        #: passage (0 = jamais) : insister prolonge le blocage. Les vidéos restantes sont
        #: comptées dans ``skipped`` et retentées au passage suivant.
        self.max_consecutive_blocks = max_consecutive_blocks
        self.consecutive_blocks = 0
        self.halted = False
        self.skipped = 0
        self._sleep = sleep
        self._fetched_once = False

    def get(self, video_id: str) -> tuple[list[Cue] | None, str]:
        """Renvoie (cues | None, statut). Statut : cache, api, yt-dlp, none, none-final,
        error, blocked, dry-run (``cache:<statut>`` pour une absence mise en cache)."""
        key = f"{video_id}|{','.join(self.languages)}"
        entry = self.cache.entry(key)
        if entry is not None:
            cached = entry["value"] or {}
            if cached.get("cues"):
                return [Cue.model_validate(c) for c in cached["cues"]], "cache"
            status = cached.get("status", RETRY_NONE)
            age = self.cache.age(key)
            fresh = age is not None and age <= self.retry_hours * 3600
            # Absence définitive : gardée. « Pas encore de sous-titres » : gardée
            # ``retry_hours`` puis retentée. En --dry-run, on relit tel quel.
            if status == FINAL_NONE or fresh or self.dry_run:
                return None, f"cache:{status}"
        if self.dry_run:
            return None, "dry-run"
        if self.halted:
            self.skipped += 1
            return None, "blocked"
        if self._fetched_once and self.delay_seconds:
            self._sleep(self.delay_seconds)
        self._fetched_once = True
        cues, status = self._fetch_api(video_id)
        if cues is None and status != "blocked-hard":
            alt, alt_status = self._fetch_ytdlp(video_id)
            if alt is not None:
                cues, status = alt, alt_status
            elif status == "blocked" or alt_status == "blocked":
                status = "blocked"
            elif status == FINAL_NONE:
                pass
            elif TRANSIENT in (status, alt_status):
                status = TRANSIENT
        if status.startswith("blocked"):
            self.blocked += 1
            self.consecutive_blocks += 1
            if self.max_consecutive_blocks and self.consecutive_blocks >= self.max_consecutive_blocks:
                self.halted = True
                log.warning("%d blocages consécutifs : arrêt des requêtes de transcription pour ce passage.",
                            self.consecutive_blocks)
            # Pas de mise en cache d'un blocage : on retentera (ex. en local).
            return None, "blocked"
        self.consecutive_blocks = 0
        if status == TRANSIENT:
            self.errors += 1
            # Pas de mise en cache d'une erreur passagère : on retentera au prochain passage.
            return None, TRANSIENT
        self.cache.set(key, {"status": status, "cues": [c.model_dump() for c in cues] if cues else []})
        return cues, status

    # -- youtube-transcript-api ------------------------------------------------
    def _fetch_api(self, video_id: str) -> tuple[list[Cue] | None, str]:
        try:
            from youtube_transcript_api import YouTubeTranscriptApi
            from youtube_transcript_api import _errors as yte
            from youtube_transcript_api.proxies import GenericProxyConfig
        except ImportError:  # pragma: no cover
            return None, "none"
        proxy_cfg = GenericProxyConfig(http_url=self.proxy, https_url=self.proxy) if self.proxy else None
        try:
            fetched = YouTubeTranscriptApi(proxy_config=proxy_cfg).fetch(video_id, languages=self.languages)
            cues = normalize_cues(fetched.snippets)
            return (cues or None), ("api" if cues else "none")
        except (yte.RequestBlocked, yte.PoTokenRequired) as exc:
            log.warning("Transcription bloquée par YouTube pour %s (%s).", video_id, type(exc).__name__)
            return None, "blocked"
        except (yte.TranscriptsDisabled, yte.VideoUnavailable, yte.VideoUnplayable,
                yte.AgeRestricted, yte.InvalidVideoId):
            return None, FINAL_NONE
        except yte.NoTranscriptFound:
            # Peut-être pas encore générés (vidéo récente) : nouvel essai plus tard.
            return None, RETRY_NONE
        except (yte.YouTubeRequestFailed, yte.YouTubeDataUnparsable) as exc:
            log.warning("Erreur passagère de transcription pour %s : %s", video_id, type(exc).__name__)
            return None, TRANSIENT
        except yte.CouldNotRetrieveTranscript as exc:
            log.warning("Transcription indisponible pour %s : %s", video_id, type(exc).__name__)
            return None, RETRY_NONE
        except Exception as exc:  # réseau, parsing…
            log.warning("Erreur transcription %s : %s", video_id, exc)
            return None, TRANSIENT

    # -- yt-dlp ------------------------------------------------------------------
    def _fetch_ytdlp(self, video_id: str) -> tuple[list[Cue] | None, str]:
        try:
            import yt_dlp  # type: ignore[import-untyped]
        except ImportError:
            return None, "none"
        with tempfile.TemporaryDirectory() as tmp:
            opts: dict[str, Any] = {
                "skip_download": True, "writesubtitles": True, "writeautomaticsub": True,
                "subtitleslangs": self.languages, "subtitlesformat": "json3",
                "outtmpl": str(Path(tmp) / "%(id)s.%(ext)s"), "quiet": True, "no_warnings": True,
            }
            if self.proxy:
                opts["proxy"] = self.proxy
            try:
                with yt_dlp.YoutubeDL(opts) as ydl:
                    ydl.download([f"https://www.youtube.com/watch?v={video_id}"])
            except Exception as exc:
                msg = str(exc).lower()
                if "sign in" in msg or "bot" in msg or "429" in msg:
                    return None, "blocked"
                log.debug("yt-dlp %s : %s", video_id, exc)
                # Échec générique (réseau, extracteur…) : passager, jamais mis en cache.
                return None, TRANSIENT
            for lang in self.languages:
                files = sorted(Path(tmp).glob(f"{video_id}.{lang}*.json3"))
                if files:
                    data = json.loads(files[0].read_text(encoding="utf-8"))
                    cues = normalize_cues(parse_json3(data))
                    if cues:
                        return cues, "yt-dlp"
        return None, "none"


def cues_text(cues: list[Cue], start: float | None = None, end: float | None = None) -> str:
    """Texte brut des cues chevauchant [start, end]."""
    sel = [c for c in cues if (end is None or c.start <= end) and (start is None or c.end >= start)]
    return " ".join(c.text for c in sel)


def format_for_prompt(cues: list[Cue]) -> str:
    """Une ligne par cue : ``[123.4] texte`` (horodatage en secondes)."""
    return "\n".join(f"[{c.start:.1f}] {c.text}" for c in cues)
