"""Découverte des vidéos YouTube (YouTube Data API v3).

Règles d'équité (ARCHITECTURE §1.1 et §8) :

- même fenêtre temporelle (``lookback_days`` ou ``--since``) pour tous les candidats ;
- mêmes plafonds par candidat (``max_videos_per_candidate``…) ;
- même liste de médias pour tous (``media.yaml``) ;
- les recherches sont triées par DATE (``order=date``), jamais par pertinence ou
  popularité ; les statistiques (vues, likes) ne sont jamais demandées ni utilisées ;
- candidats traités dans l'ordre alphabétique de leur identifiant ; si le quota ne
  suffit pas, la profondeur de recherche est réduite de la même façon pour tous.
"""

from __future__ import annotations

import logging
import os
import re
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from typing import Any

import httpx
from dateutil import parser as dateparser

from ..config import CandidateConfig, Config
from ..models import Video
from ..util import DiskCache, contains_name, parse_iso_duration

log = logging.getLogger("contrechamp.discover")

API_BASE = "https://www.googleapis.com/youtube/v3"

#: Coût en unités de quota de chaque point d'entrée (documentation YouTube Data API).
COSTS = {"channels": 1, "playlistItems": 1, "videos": 1, "search": 100}


class QuotaExceeded(Exception):
    pass


class YouTubeError(Exception):
    pass


@dataclass
class YouTubeClient:
    api_key: str | None
    cache: DiskCache
    http: httpx.Client | None = None
    dry_run: bool = False
    quota_used: int = 0
    calls: int = 0

    def __post_init__(self) -> None:
        if self.http is None:
            self.http = httpx.Client(timeout=30.0)

    def get(self, endpoint: str, params: dict[str, Any]) -> dict[str, Any] | None:
        """GET avec cache disque (la clé d'API ne fait pas partie de la clé de cache)."""
        clean = {k: v for k, v in sorted(params.items()) if v is not None}
        key = f"{endpoint}?{httpx.QueryParams(clean)}"
        cached = self.cache.get(key)
        if cached is not None:
            return cached
        if self.dry_run or not self.api_key:
            log.debug("Cache absent (pas d'appel réseau) : %s", key)
            return None
        assert self.http is not None
        resp = self.http.get(f"{API_BASE}/{endpoint}", params={**clean, "key": self.api_key})
        self.calls += 1
        self.quota_used += COSTS.get(endpoint, 1)
        if resp.status_code == 403 and "quota" in resp.text.lower():
            raise QuotaExceeded("Quota YouTube Data API épuisé pour aujourd'hui.")
        if resp.status_code >= 400:
            raise YouTubeError(f"YouTube API {endpoint} -> HTTP {resp.status_code} : {resp.text[:300]}")
        data = resp.json()
        self.cache.set(key, data)
        return data


# ---------------------------------------------------------------------------
# Chaînes
# ---------------------------------------------------------------------------

_CHANNEL_ID_IN_URL = re.compile(r"/channel/(UC[A-Za-z0-9_-]{22})")
_HANDLE_IN_URL = re.compile(r"youtube\.com/(@[^/?#]+)")
_USER_IN_URL = re.compile(r"youtube\.com/user/([^/?#]+)")


def resolve_channel_id(client: YouTubeClient, url: str | None, explicit: str | None = None) -> str | None:
    if explicit and explicit.startswith("UC"):
        return explicit
    if not url:
        return None
    m = _CHANNEL_ID_IN_URL.search(url)
    if m:
        return m.group(1)
    m = _HANDLE_IN_URL.search(url)
    params: dict[str, Any] | None = None
    if m:
        params = {"part": "id", "forHandle": m.group(1)}
    else:
        m = _USER_IN_URL.search(url)
        if m:
            params = {"part": "id", "forUsername": m.group(1)}
    if params is None:
        log.warning("URL de chaîne non reconnue (ni /channel/, ni /@handle) : %s", url)
        return None
    data = client.get("channels", params)
    items = (data or {}).get("items") or []
    return items[0]["id"] if items else None


def uploads_playlist_id(channel_id: str) -> str:
    """La playlist « uploads » d'une chaîne UCxxxx est UUxxxx (convention stable, 0 quota)."""
    return "UU" + channel_id[2:]


def list_recent_uploads(client: YouTubeClient, channel_id: str, since: date, limit: int) -> list[str]:
    ids: list[str] = []
    page: str | None = None
    since_dt = datetime(since.year, since.month, since.day, tzinfo=timezone.utc)
    for _ in range(4):  # au plus 200 vidéos parcourues
        data = client.get(
            "playlistItems",
            {"part": "contentDetails", "playlistId": uploads_playlist_id(channel_id),
             "maxResults": 50, "pageToken": page},
        )
        if not data:
            break
        stop = False
        for item in data.get("items", []):
            cd = item.get("contentDetails", {})
            published = cd.get("videoPublishedAt")
            if published and dateparser.isoparse(published) < since_dt:
                stop = True
                continue
            if cd.get("videoId"):
                ids.append(cd["videoId"])
        page = data.get("nextPageToken")
        if stop or not page or len(ids) >= limit * 4:
            break
    return ids


def search_videos(
    client: YouTubeClient, query: str, since: date, *, channel_id: str | None = None,
    max_results: int = 50, pages: int = 1, languages: list[str] | None = None,
) -> list[tuple[str, str]]:
    """Recherche triée par date. Renvoie [(videoId, channelId)]."""
    out: list[tuple[str, str]] = []
    page: str | None = None
    for _ in range(max(pages, 1)):
        data = client.get(
            "search",
            {"part": "snippet", "q": query, "type": "video", "order": "date",
             "publishedAfter": f"{since.isoformat()}T00:00:00Z", "channelId": channel_id,
             "relevanceLanguage": (languages or ["fr"])[0], "regionCode": "FR",
             "maxResults": max_results, "pageToken": page},
        )
        if not data:
            break
        for item in data.get("items", []):
            vid = (item.get("id") or {}).get("videoId")
            ch = (item.get("snippet") or {}).get("channelId", "")
            if vid:
                out.append((vid, ch))
        page = data.get("nextPageToken")
        if not page:
            break
    return out


def video_details(client: YouTubeClient, ids: list[str]) -> dict[str, dict[str, Any]]:
    """Détails (snippet, contentDetails, status). Jamais ``statistics``."""
    out: dict[str, dict[str, Any]] = {}
    unique = sorted(set(ids))
    for i in range(0, len(unique), 50):
        data = client.get(
            "videos", {"part": "snippet,contentDetails,status", "id": ",".join(unique[i:i + 50])}
        )
        for item in (data or {}).get("items", []):
            out[item["id"]] = item
    return out


# ---------------------------------------------------------------------------
# Découverte complète
# ---------------------------------------------------------------------------


@dataclass
class DiscoveryResult:
    videos: list[Video] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    quota_used: int = 0


def _to_video(item: dict[str, Any], origin: str, source_name: str) -> Video | None:
    snippet = item.get("snippet", {})
    duration = parse_iso_duration(item.get("contentDetails", {}).get("duration")) or 0.0
    title = snippet.get("title", "").strip()
    desc = snippet.get("description", "") or ""
    is_short = "#short" in (title + " " + desc).lower()
    return Video(
        id=item["id"], title=title or item["id"], channelId=snippet.get("channelId", ""),
        channelTitle=snippet.get("channelTitle", ""), publishedAt=snippet.get("publishedAt", ""),
        durationSec=duration, description=desc[:1500], origin=origin,  # type: ignore[arg-type]
        sourceName=source_name or snippet.get("channelTitle", ""), isShort=is_short,
    )


def _usable(item: dict[str, Any], cfg: Config, since: date) -> bool:
    status = item.get("status", {})
    if status.get("embeddable") is False or status.get("privacyStatus") not in (None, "public"):
        return False
    snippet = item.get("snippet", {})
    if snippet.get("liveBroadcastContent", "none") != "none":
        return False
    duration = parse_iso_duration(item.get("contentDetails", {}).get("duration")) or 0
    s = cfg.settings
    if duration < s.min_video_seconds or duration > s.max_video_seconds:
        return False
    published = snippet.get("publishedAt")
    if published:
        if dateparser.isoparse(published).date() < since:
            return False
    return True


def _mentions(item: dict[str, Any], cand: CandidateConfig) -> bool:
    snippet = item.get("snippet", {})
    text = f"{snippet.get('title', '')}\n{snippet.get('description', '')}"
    return contains_name(text, cand.search_names)


def _recent_first(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(items, key=lambda it: (it.get("snippet", {}).get("publishedAt", ""), it["id"]), reverse=True)


def discover(
    cfg: Config, client: YouTubeClient, since: date, candidate_ids: list[str] | None = None,
) -> DiscoveryResult:
    s = cfg.settings
    res = DiscoveryResult()
    cands = [
        c for c in cfg.candidates
        if c.status in s.discover_statuses and (not candidate_ids or c.id in candidate_ids)
    ]
    if not cands:
        res.warnings.append("Aucun candidat à traiter pour la découverte.")
        return res

    per_candidate: dict[str, list[str]] = {}
    all_items: dict[str, dict[str, Any]] = {}
    origin_of: dict[str, tuple[str, str]] = {}

    try:
        # --- Chaînes médias (identiques pour tous) -------------------------------
        media_ids: dict[str, str] = {}
        for m in cfg.media.media:
            cid = resolve_channel_id(client, m.youtube, m.youtubeChannelId)
            if cid:
                media_ids[cid] = m.name
            else:
                res.warnings.append(f"Chaîne média non résolue : {m.name} ({m.youtube}).")

        # --- Budget de quota réparti à parts égales ------------------------------
        mode = s.media_search_mode
        budget = max(s.youtube_quota_budget - 200, 0)
        pages = s.global_search_pages
        if mode == "per_channel" and len(cands) * len(media_ids) * 100 > budget:
            res.warnings.append(
                "Quota insuffisant pour la recherche par chaîne média : passage en recherche globale filtrée."
            )
            mode = "global"
        if mode == "global":
            affordable = budget // (100 * len(cands)) if cands else 0
            if affordable < pages:
                pages = int(affordable)
                res.warnings.append(
                    f"Quota YouTube limité : {pages} page(s) de recherche par candidat (identique pour tous)."
                )

        for cand in cands:  # ordre alphabétique des identifiants
            # Chaîne officielle
            official_ids: list[str] = []
            ch = resolve_channel_id(client, cand.socials.youtube, cand.youtubeChannelId)
            if ch:
                official_ids = list_recent_uploads(client, ch, since, s.max_videos_per_candidate)
            # Médias
            media_found: list[str] = []
            if media_ids and pages > 0:
                query = f'"{cand.name}"'
                if mode == "global":
                    for vid, vch in search_videos(client, query, since, pages=pages, languages=s.languages):
                        if vch in media_ids:
                            media_found.append(vid)
                else:
                    for mch in sorted(media_ids):
                        for vid, _ in search_videos(
                            client, query, since, channel_id=mch,
                            max_results=s.max_results_per_media_search, languages=s.languages,
                        ):
                            media_found.append(vid)

            details = video_details(client, official_ids + media_found)
            all_items.update(details)
            off = _recent_first([details[v] for v in dict.fromkeys(official_ids)
                                 if v in details and _usable(details[v], cfg, since)])
            med = _recent_first([details[v] for v in dict.fromkeys(media_found)
                                 if v in details and _usable(details[v], cfg, since)
                                 and _mentions(details[v], cand)])
            off = off[: s.max_official_per_candidate]
            med = med[: s.max_media_per_candidate]
            chosen: list[str] = []
            # Alternance officiel / média, du plus récent au plus ancien, jusqu'au plafond.
            for i in range(max(len(off), len(med))):
                for lst in (off, med):
                    if i < len(lst) and lst[i]["id"] not in chosen and len(chosen) < s.max_videos_per_candidate:
                        chosen.append(lst[i]["id"])
            for item in off:
                origin_of.setdefault(item["id"], ("official", item["snippet"].get("channelTitle", "")))
            for item in med:
                origin_of.setdefault(item["id"], ("media", media_ids.get(item["snippet"].get("channelId", ""), "")))
            per_candidate[cand.id] = chosen
            log.info("%s : %d vidéo(s) retenue(s) (%d officielles, %d médias trouvées)",
                     cand.id, len(chosen), len(off), len(med))

    except QuotaExceeded as exc:
        res.warnings.append(
            f"{exc} Découverte interrompue : les candidats suivants dans l'ordre alphabétique "
            "n'ont pas été traités. Relancer demain (les réponses déjà obtenues sont en cache)."
        )

    # --- Fusion / déduplication ----------------------------------------------
    videos: dict[str, Video] = {}
    for cid, ids in per_candidate.items():
        for vid in ids:
            item = all_items[vid]
            if vid not in videos:
                origin, name = origin_of.get(vid, ("media", ""))
                v = _to_video(item, origin, name)
                if v is None:
                    continue
                videos[vid] = v
            if cid not in videos[vid].candidateIds:
                videos[vid].candidateIds.append(cid)
    # Débats / émissions multi-invités : autres candidats nommés dans un média.
    for v in videos.values():
        if v.origin == "media":
            for cand in cands:
                if cand.id not in v.candidateIds and _mentions(all_items[v.id], cand):
                    v.candidateIds.append(cand.id)
        v.candidateIds.sort()

    res.videos = sorted(videos.values(), key=lambda v: v.id)
    res.quota_used = client.quota_used
    return res


def youtube_api_key() -> str | None:
    return os.environ.get("YOUTUBE_API_KEY") or None
