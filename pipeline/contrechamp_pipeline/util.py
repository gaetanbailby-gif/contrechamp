"""Petits utilitaires partagés : cache disque, texte, durées, JSON stable."""

from __future__ import annotations

import hashlib
import json
import logging
import re
import threading
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Callable, Iterable, TypeVar

log = logging.getLogger("contrechamp")

T = TypeVar("T")
R = TypeVar("R")


# ---------------------------------------------------------------------------
# Texte
# ---------------------------------------------------------------------------


def strip_accents(text: str) -> str:
    return "".join(
        ch for ch in unicodedata.normalize("NFKD", text) if not unicodedata.combining(ch)
    )


def normalize_text(text: str) -> str:
    """Minuscules, sans accents ni ponctuation, espaces simples (comparaison floue)."""
    text = strip_accents(text.lower())
    text = text.replace("’", "'")
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def slugify(text: str, max_len: int = 60) -> str:
    slug = normalize_text(text).replace(" ", "-")
    slug = re.sub(r"-+", "-", slug).strip("-")
    if len(slug) > max_len:
        slug = slug[:max_len].rsplit("-", 1)[0] or slug[:max_len]
    return slug or "sujet"


def contains_name(text: str, names: Iterable[str]) -> bool:
    """Vrai si ``text`` contient l'un des ``names`` (mot entier, sans accents)."""
    norm = f" {normalize_text(text)} "
    for name in names:
        n = normalize_text(name)
        if len(n) >= 3 and f" {n} " in norm:
            return True
    return False


# ---------------------------------------------------------------------------
# Durées
# ---------------------------------------------------------------------------

_ISO_DURATION = re.compile(
    r"^P(?:(?P<d>\d+)D)?(?:T(?:(?P<h>\d+)H)?(?:(?P<m>\d+)M)?(?:(?P<s>\d+(?:\.\d+)?)S)?)?$"
)


def parse_iso_duration(value: str | None) -> float | None:
    """``PT1H2M3S`` -> 3723.0 ; ``P0D`` (direct) -> 0.0 ; invalide -> None."""
    if not value:
        return None
    m = _ISO_DURATION.match(value.strip())
    if not m:
        return None
    d, h, mi, s = (m.group(k) for k in ("d", "h", "m", "s"))
    return (
        int(d or 0) * 86400 + int(h or 0) * 3600 + int(mi or 0) * 60 + float(s or 0)
    )


def parse_timestamp(value: float | int | str | None) -> float | None:
    """``"1:24"`` -> 84 ; ``"1:02:05"`` -> 3725 ; ``"90"`` / 90 -> 90 ; ``"1m30s"`` -> 90."""
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value) if value >= 0 else None
    s = str(value).strip().lower()
    if re.fullmatch(r"\d+(?:\.\d+)?", s):
        return float(s)
    if re.fullmatch(r"\d+(?::\d{1,2}){1,2}(?:\.\d+)?", s):
        total = 0.0
        for part in s.split(":"):
            total = total * 60 + float(part)
        return total
    m = re.fullmatch(r"(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?", s)
    if m and any(m.groups()):
        h, mi, sec = m.groups()
        return int(h or 0) * 3600 + int(mi or 0) * 60 + float(sec or 0)
    return None


def round_sec(x: float) -> float:
    """Arrondi à 0,1 s, rendu entier si possible (JSON plus lisible)."""
    r = round(float(x), 1)
    return int(r) if r == int(r) else r


# ---------------------------------------------------------------------------
# JSON
# ---------------------------------------------------------------------------


def dump_json(data: Any) -> str:
    return json.dumps(data, ensure_ascii=False, indent=2) + "\n"


def write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(dump_json(data), encoding="utf-8")
    tmp.replace(path)


def read_json(path: Path, default: Any = None) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        log.warning("Lecture JSON impossible (%s) : %s", path, exc)
        return default


def stable_hash(*parts: Any) -> str:
    h = hashlib.sha256()
    for p in parts:
        h.update(json.dumps(p, sort_keys=True, ensure_ascii=False, default=str).encode())
        h.update(b"\x00")
    return h.hexdigest()


class DiskCache:
    """Cache JSON clé -> valeur, un fichier par entrée, sous ``root/namespace``.

    Chaque entrée garde l'heure d'écriture (``ts``, secondes epoch). ``get(key,
    max_age=...)`` considère une entrée plus ancienne que ``max_age`` secondes
    comme absente (les entrées sans ``ts`` écrites par une ancienne version sont
    alors considérées comme périmées). ``max_age=None`` : pas d'expiration.
    """

    def __init__(self, root: Path, namespace: str, enabled: bool = True,
                 clock: Callable[[], float] | None = None):
        self.dir = root / namespace
        self.enabled = enabled
        self._lock = threading.Lock()
        self._clock = clock or time.time

    def _path(self, key: str) -> Path:
        digest = hashlib.sha256(key.encode()).hexdigest()
        return self.dir / digest[:2] / f"{digest}.json"

    def entry(self, key: str) -> dict[str, Any] | None:
        """Entrée brute ``{"key", "value", "ts"?}`` (sans contrôle d'âge)."""
        if not self.enabled:
            return None
        data = read_json(self._path(key))
        if isinstance(data, dict) and "value" in data:
            return data
        return None

    def age(self, key: str) -> float | None:
        """Âge de l'entrée en secondes (None si absente ou sans horodatage)."""
        e = self.entry(key)
        if e is None or not isinstance(e.get("ts"), (int, float)):
            return None
        return max(self._clock() - float(e["ts"]), 0.0)

    def get(self, key: str, max_age: float | None = None) -> Any | None:
        e = self.entry(key)
        if e is None:
            return None
        if max_age is not None:
            ts = e.get("ts")
            if not isinstance(ts, (int, float)) or self._clock() - float(ts) > max_age:
                return None
        return e["value"]

    def get_stale(self, key: str) -> Any | None:
        """Valeur même périmée (repli quand le réseau ou le quota fait défaut)."""
        e = self.entry(key)
        return None if e is None else e["value"]

    def set(self, key: str, value: Any) -> None:
        if not self.enabled:
            return
        with self._lock:
            write_json(self._path(key), {"key": key, "value": value, "ts": round(self._clock(), 3)})


def seeded_int(*parts: Any) -> int:
    """Entier déterministe (32 bits) dérivé de ``parts`` : rotations équitables."""
    return int(stable_hash(*parts)[:8], 16)


def rotate(items: list[T], seed: Any) -> list[T]:
    """Rotation déterministe de ``items`` (point de départ dérivé de ``seed``)."""
    if not items:
        return []
    k = seeded_int("rotate", seed) % len(items)
    return items[k:] + items[:k]


# ---------------------------------------------------------------------------
# Parallélisme ordonné
# ---------------------------------------------------------------------------


def ordered_map(fn: Callable[[T], R], items: list[T], workers: int = 1) -> list[R]:
    """``map`` en parallèle qui conserve l'ordre d'entrée (sortie déterministe)."""
    if workers <= 1 or len(items) <= 1:
        return [fn(i) for i in items]
    with ThreadPoolExecutor(max_workers=workers) as pool:
        return list(pool.map(fn, items))
