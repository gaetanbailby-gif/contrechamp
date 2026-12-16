"""Découverte des vidéos YouTube (YouTube Data API v3).

Règles d'équité (ARCHITECTURE §1.1 et §8) :

- même fenêtre temporelle (``lookback_days`` ou ``--since``) pour tous les candidats ;
- mêmes plafonds par candidat (``max_videos_per_candidate``…), y compris pour les
  émissions à plusieurs invités (aucune attribution hors plafond) ;
- même liste de médias pour tous (``media.yaml``) ; en mode ``uploads`` (défaut),
  les mises en ligne de chaque média sont parcourues jusqu'au début de la fenêtre,
  une seule fois pour tous : la profondeur de recherche ne dépend ni de la notoriété
  ni du volume de vidéos qui citent un candidat ailleurs sur YouTube ;
- attribution d'une vidéo à un candidat : nom complet ou variante NON ambiguë
  (``CandidateConfig.attribution_names``), jamais un prénom ou un sigle seul ;
- tri par DATE uniquement ; les statistiques (vues, likes) ne sont jamais demandées ;
- ordre de traitement des candidats : rotation déterministe dont le point de départ
  change à chaque fenêtre (graine = date de début) ; si le quota ne suffit pas, le
  passage est marqué « dégradé » et l'étape échoue plutôt que de publier une
  découverte partielle qui pénaliserait toujours les mêmes candidats.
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
from ..util import DiskCache, contains_name, parse_iso_duration, rotate

log = logging.getLogger("parallax.discover")

API_BASE = "https://www.googleapis.com/youtube/v3"

#: Coût en unités de quota de chaque point d'entrée (documentation YouTube Data API).
COSTS = {"channels": 1, "playlistItems": 1, "videos": 1, "search": 100}


class QuotaExceeded(Exception):
    pass


class YouTubeError(Exception):
    def __init__(self, message: str, status_code: int | None = None):
        super().__init__(message)
        self.status_code = status_code


@dataclass
class YouTubeClient:
    api_key: str | None
    cache: DiskCache
    http: httpx.Client | None = None
    dry_run: bool = False
    quota_used: int = 0
    calls: int = 0
    #: Plafond d'unités pour ce passage (None : pas de plafond local).
    budget: int | None = None
    #: Validité du cache par point d'entrée, en secondes (None : sans expiration).
    #: Les listes (mises en ligne, recherches) et les statuts de vidéos changent :
    #: une réponse ancienne figerait les vidéos découvertes. Seule la résolution
    #: handle -> identifiant de chaîne est stable.
    max_age: dict[str, float | None] = field(default_factory=lambda: {
        "channels": None, "playlistItems": 12 * 3600, "search": 12 * 3600, "videos": 24 * 3600,
    })

    def __post_init__(self) -> None:
        if self.http is None:
            self.http = httpx.Client(timeout=30.0)

    def get(self, endpoint: str, params: dict[str, Any]) -> dict[str, Any] | None:
        """GET avec cache disque (la clé d'API ne fait pas partie de la clé de cache)."""
        clean = {k: v for k, v in sorted(params.items()) if v is not None}
        key = f"{endpoint}?{httpx.QueryParams(clean)}"
        cached = self.cache.get(key, max_age=self.max_age.get(endpoint, 24 * 3600))
        if cached is not None:
            return cached
        if self.dry_run or not self.api_key:
            stale = self.cache.get_stale(key) if self.dry_run else None
            log.debug("Cache absent ou périmé (pas d'appel réseau) : %s", key)
            return stale
        cost = COSTS.get(endpoint, 1)
        if self.budget is not None and self.quota_used + cost > self.budget:
            raise QuotaExceeded(
                f"Budget de quota YouTube du passage atteint ({self.quota_used}/{self.budget} unités)."
            )
        assert self.http is not None
        resp = self.http.get(f"{API_BASE}/{endpoint}", params={**clean, "key": self.api_key})
        self.calls += 1
        self.quota_used += cost
        if resp.status_code == 403 and "quota" in resp.text.lower():
            raise QuotaExceeded("Quota YouTube Data API épuisé pour aujourd'hui.")
        if resp.status_code >= 400:
            raise YouTubeError(f"YouTube API {endpoint} -> HTTP {resp.status_code} : {resp.text[:300]}",
                               resp.status_code)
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


def _uploads_with_fallback(client: YouTubeClient, label: str, channel_id: str, url: str | None,
                           fetch, warnings: list[str]):
    """Appelle ``fetch(channel_id)`` ; si la playlist « uploads » est introuvable (404 :
    identifiant de chaîne erroné dans la configuration), réessaie avec la chaîne résolue
    depuis l'URL (/@handle). Si rien ne marche, la chaîne est ignorée avec un
    avertissement au lieu de faire échouer tout le passage.
    Renvoie (identifiant de chaîne effectif, résultat) ou (None, None)."""
    try:
        return channel_id, fetch(channel_id)
    except YouTubeError as exc:
        if exc.status_code != 404:
            raise
    alt = resolve_channel_id(client, url) if url else None
    if alt and alt != channel_id:
        try:
            result = fetch(alt)
        except YouTubeError as exc:
            if exc.status_code != 404:
                raise
        else:
            warnings.append(
                f"{label} : identifiant de chaîne {channel_id} introuvable ; chaîne {alt} (résolue "
                f"depuis {url}) utilisée à la place. Corriger youtubeChannelId dans la configuration."
            )
            return alt, result
    warnings.append(
        f"{label} : chaîne {channel_id} introuvable sur YouTube (playlist des mises en ligne "
        "absente) ; ignorée. Vérifier youtubeChannelId / l'URL dans la configuration."
    )
    return None, None


def uploads_playlist_id(channel_id: str) -> str:
    """La playlist « uploads » d'une chaîne UCxxxx est UUxxxx (convention stable, 0 quota)."""
    return "UU" + channel_id[2:]


def _since_dt(since: date) -> datetime:
    return datetime(since.year, since.month, since.day, tzinfo=timezone.utc)


def list_recent_uploads(client: YouTubeClient, channel_id: str, since: date, limit: int,
                        max_pages: int = 4) -> list[str]:
    """Identifiants des mises en ligne d'une chaîne officielle depuis ``since``."""
    ids: list[str] = []
    page: str | None = None
    since_dt = _since_dt(since)
    for _ in range(max(max_pages, 1)):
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


def list_channel_uploads(client: YouTubeClient, channel_id: str, since: date,
                         max_pages: int) -> tuple[list[dict[str, Any]], bool]:
    """Toutes les mises en ligne d'une chaîne (média) depuis ``since``, avec titre et
    description (``snippet`` : même coût). Renvoie (éléments, fenêtre_complète)."""
    out: list[dict[str, Any]] = []
    page: str | None = None
    since_dt = _since_dt(since)
    complete = False
    for _ in range(max(max_pages, 1)):
        data = client.get(
            "playlistItems",
            {"part": "snippet,contentDetails", "playlistId": uploads_playlist_id(channel_id),
             "maxResults": 50, "pageToken": page},
        )
        if not data:
            complete = True
            break
        stop = False
        for item in data.get("items", []):
            cd = item.get("contentDetails", {})
            sn = item.get("snippet", {})
            published = cd.get("videoPublishedAt") or sn.get("publishedAt")
            if published and dateparser.isoparse(published) < since_dt:
                stop = True
                continue
            if cd.get("videoId"):
                out.append({"id": cd["videoId"], "title": sn.get("title", ""),
                            "description": sn.get("description", "") or ""})
        page = data.get("nextPageToken")
        if stop or not page:
            complete = True
            break
    return out, complete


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
    #: True si le quota a manqué : découverte partielle, à ne pas publier.
    degraded: bool = False
    #: Ordre de traitement des candidats (rotation) : consigné dans le rapport.
    order: list[str] = field(default_factory=list)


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
    """Vrai si la vidéo nomme le candidat (nom complet ou variante non ambiguë)."""
    snippet = item.get("snippet", item)
    text = f"{snippet.get('title', '')}\n{snippet.get('description', '')}"
    return contains_name(text, cand.attribution_names)


def _recent_first(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(items, key=lambda it: (it.get("snippet", {}).get("publishedAt", ""), it["id"]), reverse=True)


def discover(
    cfg: Config, client: YouTubeClient, since: date, candidate_ids: list[str] | None = None,
    seed: str | None = None,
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
    if client.budget is None:
        client.budget = s.youtube_quota_budget
    client.max_age.update({
        "playlistItems": s.youtube_list_cache_hours * 3600, "search": s.youtube_list_cache_hours * 3600,
        "videos": s.youtube_videos_cache_hours * 3600,
    })
    # Rotation : le point de départ change à chaque fenêtre ; un éventuel manque de
    # quota ne retombe donc pas toujours sur la fin de l'alphabet.
    ordered = rotate(cands, seed or since.isoformat())
    res.order = [c.id for c in ordered]

    per_candidate: dict[str, list[str]] = {}
    all_items: dict[str, dict[str, Any]] = {}
    origin_of: dict[str, tuple[str, str]] = {}
    media_ids: dict[str, str] = {}
    pool: list[str] = []  # vidéos médias candidates (communes à tous)

    try:
        # --- Chaînes médias (identiques pour tous) -------------------------------
        media_urls: dict[str, str | None] = {}
        for m in cfg.media.media:
            cid = resolve_channel_id(client, m.youtube, m.youtubeChannelId)
            if cid:
                media_ids[cid] = m.name
                media_urls[cid] = m.youtube
            else:
                res.warnings.append(f"Chaîne média non résolue : {m.name} ({m.youtube}).")

        mode = s.media_search_mode
        if mode == "per_channel" and len(cands) * len(media_ids) * 100 > max(s.youtube_quota_budget - 500, 0):
            res.warnings.append(
                "Quota insuffisant pour la recherche par (média, candidat) : passage au parcours des "
                "mises en ligne des médias (identique pour tous)."
            )
            mode = "uploads"

        # --- Vivier commun de vidéos médias --------------------------------------
        if media_ids and mode == "uploads":
            seen: set[str] = set()
            for mch in sorted(media_ids):
                name = media_ids[mch]
                real, got = _uploads_with_fallback(
                    client, name, mch, media_urls.get(mch),
                    lambda ch: list_channel_uploads(client, ch, since, s.media_uploads_max_pages),
                    res.warnings,
                )
                if real is None:
                    del media_ids[mch]
                    continue
                if real != mch:
                    del media_ids[mch]
                    media_ids[real] = name
                items, complete = got
                if not complete:
                    res.warnings.append(
                        f"{name} : plus de {s.media_uploads_max_pages * 50} vidéos depuis le "
                        f"{since.isoformat()} ; seules les plus récentes ont été parcourues (même limite pour "
                        "tous les candidats)."
                    )
                for it in items:
                    if it["id"] in seen:
                        continue
                    seen.add(it["id"])
                    if any(_mentions(it, c) for c in cands):
                        pool.append(it["id"])
        elif media_ids:  # per_channel : en largeur (média par média, tous les candidats)
            seen = set()
            for mch in sorted(media_ids):
                for cand in ordered:
                    for vid, _ in search_videos(
                        client, f'"{cand.name}"', since, channel_id=mch,
                        max_results=s.max_results_per_media_search, languages=s.languages,
                    ):
                        if vid not in seen:
                            seen.add(vid)
                            pool.append(vid)
        details = video_details(client, pool)
        all_items.update(details)
        usable_media = [
            details[v] for v in pool
            if v in details and details[v].get("snippet", {}).get("channelId", "") in media_ids
            and _usable(details[v], cfg, since)
        ]

        # --- Chaînes officielles --------------------------------------------------
        official: dict[str, list[str]] = {}
        for cand in ordered:
            ch = resolve_channel_id(client, cand.socials.youtube, cand.youtubeChannelId)
            if ch:
                _, ids = _uploads_with_fallback(
                    client, cand.name, ch, cand.socials.youtube,
                    lambda c: list_recent_uploads(client, c, since, s.max_videos_per_candidate,
                                                  s.official_uploads_max_pages),
                    res.warnings,
                )
                if ids is not None:
                    official[cand.id] = ids
        all_items.update(video_details(client, [v for ids in official.values() for v in ids]))

        # --- Sélection plafonnée, identique pour tous -----------------------------
        for cand in ordered:
            off = _recent_first([all_items[v] for v in dict.fromkeys(official.get(cand.id, []))
                                 if v in all_items and _usable(all_items[v], cfg, since)])
            med = _recent_first([it for it in usable_media if _mentions(it, cand)])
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
        res.degraded = True
        hours = s.youtube_list_cache_hours
        res.warnings.append(
            f"{exc} Découverte INCOMPLÈTE : passage dégradé, la découverte n'est pas publiée (elle "
            "désavantagerait les candidats non traités). Relancer après la remise à zéro du quota "
            f"(minuit, heure du Pacifique) ; les réponses déjà obtenues restent en cache {hours:g} h."
        )

    # --- Fusion / déduplication ----------------------------------------------
    # Une émission à plusieurs invités est rattachée à chaque candidat qui l'a
    # retenue dans SA sélection plafonnée (vivier commun) : pas d'ajout hors plafond.
    videos: dict[str, Video] = {}
    for cid in sorted(per_candidate):
        for vid in per_candidate[cid]:
            item = all_items[vid]
            if vid not in videos:
                origin, name = origin_of.get(vid, ("media", ""))
                v = _to_video(item, origin, name)
                if v is None:
                    continue
                videos[vid] = v
            if cid not in videos[vid].candidateIds:
                videos[vid].candidateIds.append(cid)
    for v in videos.values():
        v.candidateIds.sort()

    res.videos = sorted(videos.values(), key=lambda v: v.id)
    res.quota_used = client.quota_used
    return res


def youtube_api_key() -> str | None:
    return os.environ.get("YOUTUBE_API_KEY") or None
