"""Analyse des URLs de vidéos (miroir Python de ``src/lib/platforms.ts``)."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal
from urllib.parse import parse_qs, urlparse

from .util import parse_timestamp

Platform = Literal["youtube", "tiktok", "instagram", "facebook", "video", "text"]

YOUTUBE_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")


@dataclass
class ParsedVideo:
    platform: Platform
    url: str
    videoId: str | None = None
    aspect: str | None = None
    start: float | None = None


def _host(netloc: str) -> str:
    host = netloc.lower().split("@")[-1].split(":")[0]
    for prefix in ("www.", "m.", "mobile.", "web."):
        if host.startswith(prefix):
            host = host[len(prefix):]
    return host


def parse_video_url(raw: str) -> ParsedVideo | None:
    """Reconnaît YouTube, TikTok, Instagram, Facebook et les fichiers vidéo directs."""
    if not raw:
        return None
    url = raw.strip()
    if not re.match(r"^https?://", url, re.I):
        url = "https://" + url
    try:
        u = urlparse(url)
    except ValueError:
        return None
    host = _host(u.netloc)
    path = u.path or "/"
    qs = parse_qs(u.query)
    parts = [p for p in path.split("/") if p]

    # ----------------------------------------------------------------- YouTube
    if host in ("youtube.com", "youtube-nocookie.com", "music.youtube.com", "youtu.be"):
        vid: str | None = None
        aspect: str | None
        aspect = "16:9"
        if host == "youtu.be" and parts:
            vid = parts[0]
        elif parts[:1] == ["watch"] or path == "/watch":
            vid = qs.get("v", [""])[0] or None
        elif parts and parts[0] in ("shorts", "live", "embed", "v") and len(parts) > 1:
            vid = parts[1]
            if parts[0] == "shorts":
                aspect = "9:16"
        if not vid or not YOUTUBE_ID.match(vid):
            return None
        start = parse_timestamp((qs.get("t") or qs.get("start") or [""])[0] or None)
        canonical = (
            f"https://www.youtube.com/shorts/{vid}"
            if aspect == "9:16"
            else f"https://www.youtube.com/watch?v={vid}"
        )
        return ParsedVideo("youtube", canonical, vid, aspect, start)

    # ------------------------------------------------------------------ TikTok
    if host.endswith("tiktok.com"):
        m = re.search(r"/video/(\d+)", path)
        if m:
            return ParsedVideo("tiktok", url.split("?")[0], m.group(1), "9:16")
        m = re.search(r"/player/v1/(\d+)", path) or re.search(r"/embed/(?:v2/)?(\d+)", path)
        if m:
            return ParsedVideo("tiktok", f"https://www.tiktok.com/video/{m.group(1)}", m.group(1), "9:16")
        # Lien court (vm.tiktok.com/…) : ID non résolu.
        return ParsedVideo("tiktok", url, None, "9:16")

    # --------------------------------------------------------------- Instagram
    if host in ("instagram.com", "instagr.am"):
        if len(parts) >= 2 and parts[0] in ("reel", "reels", "p", "tv"):
            code = parts[1]
            aspect = "9:16" if parts[0] in ("reel", "reels") else None
            kind = "reel" if parts[0] in ("reel", "reels") else parts[0]
            return ParsedVideo("instagram", f"https://www.instagram.com/{kind}/{code}/", code, aspect)
        if len(parts) >= 3 and parts[1] in ("reel", "p", "tv"):  # /<user>/reel/<code>
            return ParsedVideo("instagram", f"https://www.instagram.com/{parts[1]}/{parts[2]}/", parts[2],
                               "9:16" if parts[1] == "reel" else None)
        return None

    # ---------------------------------------------------------------- Facebook
    if host in ("facebook.com", "fb.watch", "fb.com"):
        vid = None
        aspect = None
        m = re.search(r"/videos/(?:[^/]+/)?(\d+)", path) or re.search(r"/reel/(\d+)", path)
        if m:
            vid = m.group(1)
        elif "v" in qs:
            vid = qs["v"][0]
        aspect = "9:16" if "/reel/" in path else None
        return ParsedVideo("facebook", url, vid, aspect)

    # ------------------------------------------------------------ Fichier direct
    if u.scheme == "https" and re.search(r"\.(mp4|m3u8|webm|mov)$", path, re.I):
        return ParsedVideo("video", url)

    return None
