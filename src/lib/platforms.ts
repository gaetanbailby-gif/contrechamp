/**
 * Plateformes vidéo : reconnaissance d'URL, URL d'intégration, miniatures.
 *
 * Fonctions pures, sans dépendance à React Native (testées dans
 * src/lib/__tests__/platforms.test.ts). Le parsing d'URL est fait à la main
 * (pas de `new URL()`), car l'implémentation de `URL` de React Native est
 * incomplète selon les versions.
 */
import type { AspectRatio, Clip, Platform } from '@/types/content';

export interface ParsedVideo {
  platform: Platform;
  videoId?: string;
  url: string;
  aspect?: AspectRatio;
  start?: number;
}

// ---------------------------------------------------------------------------
// Découpage d'URL
// ---------------------------------------------------------------------------

interface UrlParts {
  host: string; // en minuscules, sans port ni "www."
  path: string; // commence par "/" (ou chaîne vide)
  query: Record<string, string>;
  hash: string; // sans "#"
  /** URL normalisée (https, sans espaces). */
  normalized: string;
}

const URL_RE = /^(https?):\/\/([^/?#\s]+)([^?#\s]*)(\?[^#\s]*)?(#\S*)?$/i;

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

function parseQuery(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  const s = raw.replace(/^[?#]/, '');
  if (!s) return out;
  for (const pair of s.split('&')) {
    if (!pair) continue;
    const eq = pair.indexOf('=');
    const key = safeDecode(eq === -1 ? pair : pair.slice(0, eq));
    const value = eq === -1 ? '' : safeDecode(pair.slice(eq + 1));
    if (key && !(key in out)) out[key] = value;
  }
  return out;
}

function splitUrl(input: string): UrlParts | null {
  let s = input.trim();
  if (!s) return null;
  // Lien sans schéma ("youtu.be/xxx", "www.tiktok.com/…").
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) {
    if (s.startsWith('//')) s = 'https:' + s;
    else s = 'https://' + s;
  }
  const m = URL_RE.exec(s);
  if (!m) return null;
  let authority = m[2];
  // Retire d'éventuels identifiants "user:pass@".
  const at = authority.lastIndexOf('@');
  if (at !== -1) authority = authority.slice(at + 1);
  const hostWithPort = authority.toLowerCase();
  const host = hostWithPort.replace(/:\d+$/, '').replace(/\.$/, '');
  if (!host.includes('.') || !/^[a-z0-9.-]+$/.test(host)) return null;
  const path = m[3] ?? '';
  const rawQuery = m[4] ?? '';
  const rawHash = m[5] ?? '';
  return {
    host: host.replace(/^www\./, ''),
    path,
    query: parseQuery(rawQuery),
    hash: rawHash.replace(/^#/, ''),
    normalized: `https://${hostWithPort}${path}${rawQuery}${rawHash}`,
  };
}

function hostIs(host: string, domain: string): boolean {
  return host === domain || host.endsWith('.' + domain);
}

/**
 * Convertit un paramètre de temps YouTube en secondes :
 * "90", "90s", "1m30s", "1h2m3s", "1:30", "01:02:03". Renvoie undefined si invalide.
 */
export function parseTimeParam(raw: string | undefined | null): number | undefined {
  if (raw == null) return undefined;
  const s = String(raw).trim().toLowerCase();
  if (!s) return undefined;
  if (/^\d+(\.\d+)?$/.test(s)) return Math.floor(Number(s));
  if (/^\d+(\.\d+)?s$/.test(s)) return Math.floor(Number(s.slice(0, -1)));
  const hms = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(s);
  if (hms && (hms[1] || hms[2] || hms[3])) {
    return Number(hms[1] ?? 0) * 3600 + Number(hms[2] ?? 0) * 60 + Number(hms[3] ?? 0);
  }
  const colon = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})$/.exec(s);
  if (colon) {
    return Number(colon[1] ?? 0) * 3600 + Number(colon[2]) * 60 + Number(colon[3]);
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Plateformes
// ---------------------------------------------------------------------------

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

function parseYouTube(u: UrlParts): ParsedVideo | null {
  const host = u.host;
  let id: string | undefined;
  let shorts = false;

  if (host === 'youtu.be') {
    id = u.path.split('/')[1];
  } else if (
    hostIs(host, 'youtube.com') ||
    hostIs(host, 'youtube-nocookie.com')
  ) {
    const segs = u.path.split('/').filter(Boolean);
    const first = (segs[0] ?? '').toLowerCase();
    if (first === 'watch' || first === 'watch_videos') {
      id = u.query.v;
    } else if (first === 'shorts') {
      id = segs[1];
      shorts = true;
    } else if (first === 'live' || first === 'embed' || first === 'v' || first === 'e') {
      id = segs[1];
    } else if (first === '' && u.query.v) {
      id = u.query.v;
    } else if (first === 'attribution_link' && u.query.u) {
      const inner = splitUrl('https://www.youtube.com' + u.query.u);
      return inner ? parseYouTube(inner) : null;
    }
  } else {
    return null;
  }

  if (!id || !YT_ID_RE.test(id)) return null;

  const hashQuery = parseQuery(u.hash);
  const start =
    parseTimeParam(u.query.t) ??
    parseTimeParam(u.query.start) ??
    parseTimeParam(hashQuery.t) ??
    parseTimeParam(hashQuery.start);

  const parsed: ParsedVideo = {
    platform: 'youtube',
    videoId: id,
    url: shorts
      ? `https://www.youtube.com/shorts/${id}`
      : `https://www.youtube.com/watch?v=${id}`,
  };
  if (shorts) parsed.aspect = '9:16';
  if (start !== undefined && start > 0) parsed.start = start;
  return parsed;
}

function parseTikTok(u: UrlParts): ParsedVideo | null {
  if (!hostIs(u.host, 'tiktok.com')) return null;
  const segs = u.path.split('/').filter(Boolean);

  // Liens courts (vm.tiktok.com/XXXX, vt.tiktok.com/XXXX, tiktok.com/t/XXXX) :
  // l'ID ne peut pas être résolu sans requête réseau.
  const isShortHost = u.host === 'vm.tiktok.com' || u.host === 'vt.tiktok.com';
  if (isShortHost || (segs[0] === 't' && segs[1])) {
    if (isShortHost && segs.length === 0) return null;
    const clean = u.normalized.split(/[?#]/)[0];
    return { platform: 'tiktok', url: clean, aspect: '9:16' };
  }

  let id: string | undefined;
  let user: string | undefined;
  const videoIdx = segs.indexOf('video');
  if (videoIdx !== -1) {
    id = segs[videoIdx + 1];
    if (videoIdx > 0 && segs[videoIdx - 1].startsWith('@')) user = segs[videoIdx - 1];
  } else if (segs[0] === 'embed') {
    id = segs[1] === 'v2' ? segs[2] : segs[1];
  } else if (segs[0] === 'player' && segs[1] === 'v1') {
    id = segs[2];
  } else if (segs[0] === 'v' && segs[1]) {
    id = segs[1].replace(/\.html$/, '');
  }
  if (!id || !/^\d{6,25}$/.test(id)) return null;
  return {
    platform: 'tiktok',
    videoId: id,
    url: user
      ? `https://www.tiktok.com/${user}/video/${id}`
      : `https://www.tiktok.com/video/${id}`,
    aspect: '9:16',
  };
}

function parseInstagram(u: UrlParts): ParsedVideo | null {
  if (!hostIs(u.host, 'instagram.com') && u.host !== 'instagr.am') return null;
  const segs = u.path.split('/').filter(Boolean);
  const kinds = ['reel', 'reels', 'p', 'tv'];
  // Formats "/reel/CODE/" et "/nom_du_compte/reel/CODE/".
  let idx = kinds.indexOf(segs[0] ?? '') !== -1 ? 0 : -1;
  if (idx === -1 && segs.length >= 3 && kinds.indexOf(segs[1]) !== -1) idx = 1;
  if (idx === -1) return null;
  const kind = segs[idx];
  const code = segs[idx + 1];
  if (!code || !/^[A-Za-z0-9_-]{5,64}$/.test(code)) return null;
  const canonicalKind = kind === 'reels' ? 'reel' : kind;
  const parsed: ParsedVideo = {
    platform: 'instagram',
    videoId: code,
    url: `https://www.instagram.com/${canonicalKind}/${code}/`,
  };
  if (canonicalKind === 'reel' || canonicalKind === 'tv') parsed.aspect = '9:16';
  return parsed;
}

function parseFacebook(u: UrlParts): ParsedVideo | null {
  const host = u.host;
  if (host === 'fb.watch') {
    const segs = u.path.split('/').filter(Boolean);
    if (!segs[0]) return null;
    return { platform: 'facebook', url: `https://fb.watch/${segs[0]}/` };
  }
  if (!hostIs(host, 'facebook.com') && !hostIs(host, 'fb.com')) return null;
  const segs = u.path.split('/').filter(Boolean);
  const first = (segs[0] ?? '').toLowerCase();

  // facebook.com/watch/?v=123 , facebook.com/watch?v=123 , /video.php?v=123
  if ((first === 'watch' || first === 'video.php' || first === 'video') && u.query.v) {
    if (!/^\d+$/.test(u.query.v)) return null;
    return {
      platform: 'facebook',
      url: `https://www.facebook.com/watch/?v=${u.query.v}`,
    };
  }
  // facebook.com/reel/123
  if (first === 'reel' && segs[1] && /^\d+$/.test(segs[1])) {
    return {
      platform: 'facebook',
      url: `https://www.facebook.com/reel/${segs[1]}`,
      aspect: '9:16',
    };
  }
  // facebook.com/share/v/XXXX , /share/r/XXXX (liens de partage)
  if (first === 'share' && (segs[1] === 'v' || segs[1] === 'r') && segs[2]) {
    const parsed: ParsedVideo = {
      platform: 'facebook',
      url: `https://www.facebook.com/share/${segs[1]}/${segs[2]}/`,
    };
    if (segs[1] === 'r') parsed.aspect = '9:16';
    return parsed;
  }
  // facebook.com/<page>/videos/<slug>/<id>/ ou /<page>/videos/<id>
  const vIdx = segs.findIndex((s) => s.toLowerCase() === 'videos');
  if (vIdx !== -1) {
    const after = segs.slice(vIdx + 1);
    const id = [...after].reverse().find((s) => /^\d{5,}$/.test(s));
    if (!id) return null;
    const prefix = segs.slice(0, vIdx).join('/');
    return {
      platform: 'facebook',
      url: `https://www.facebook.com/${prefix ? prefix + '/' : ''}videos/${id}/`,
    };
  }
  return null;
}

const VIDEO_EXT_RE = /\.(mp4|m3u8|webm|mov)$/i;

function parseDirectVideo(u: UrlParts): ParsedVideo | null {
  if (!VIDEO_EXT_RE.test(u.path)) return null;
  return { platform: 'video', url: u.normalized.split('#')[0] };
}

/**
 * Reconnaît une URL de vidéo (YouTube, TikTok, Instagram, Facebook ou fichier
 * vidéo direct). Renvoie null si l'URL n'est pas reconnue. Les URL http sont
 * converties en https ; l'URL renvoyée est canonique quand c'est possible.
 */
export function parseVideoUrl(input: string): ParsedVideo | null {
  if (typeof input !== 'string') return null;
  const u = splitUrl(input);
  if (!u) return null;
  return (
    parseYouTube(u) ??
    parseTikTok(u) ??
    parseInstagram(u) ??
    parseFacebook(u) ??
    parseDirectVideo(u)
  );
}

// ---------------------------------------------------------------------------
// À partir d'un Clip
// ---------------------------------------------------------------------------

/** ID plateforme du clip : `clip.videoId`, sinon déduit de `clip.url`. */
export function resolveVideoId(clip: Clip): string | undefined {
  if (clip.videoId) return clip.videoId;
  if (clip.platform === 'video' || clip.platform === 'text' || clip.platform === 'facebook') {
    return undefined;
  }
  const parsed = parseVideoUrl(clip.url);
  return parsed && parsed.platform === clip.platform ? parsed.videoId : undefined;
}

/** Format d'image du clip, avec valeurs par défaut par plateforme. */
export function resolveAspect(clip: Clip): AspectRatio | undefined {
  if (clip.aspect) return clip.aspect;
  switch (clip.platform) {
    case 'youtube': {
      const parsed = parseVideoUrl(clip.url);
      return parsed?.aspect ?? '16:9';
    }
    case 'tiktok':
    case 'instagram':
      return '9:16';
    case 'facebook':
      return parseVideoUrl(clip.url)?.aspect;
    default:
      return undefined;
  }
}

/** Rapport largeur / hauteur numérique d'un AspectRatio. */
export function aspectValue(aspect: AspectRatio): number {
  switch (aspect) {
    case '9:16':
      return 9 / 16;
    case '1:1':
      return 1;
    case '4:5':
      return 4 / 5;
    case '16:9':
    default:
      return 16 / 9;
  }
}

function validSeconds(n: number | undefined): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0;
}

export const TIKTOK_PLAYER_PARAMS =
  'loop=0&music_info=0&description=0&rel=0&controls=0&progress_bar=0&play_button=0' +
  '&volume_control=0&fullscreen_button=0&timestamp=0&native_context_menu=0&closed_caption=1';

/**
 * URL d'intégration (iframe / WebView) du clip, ou null si impossible
 * (texte, ID introuvable). YouTube : bornes start/end respectées ; l'appelant
 * web ajoute `&origin=…`.
 */
export function embedUrl(
  clip: Clip,
  opts?: { autoplay?: boolean; muted?: boolean },
): string | null {
  const autoplay = opts?.autoplay ?? true;
  const muted = opts?.muted ?? false;
  switch (clip.platform) {
    case 'youtube': {
      const id = resolveVideoId(clip);
      if (!id) return null;
      const params: string[] = [];
      if (validSeconds(clip.start)) params.push(`start=${Math.floor(clip.start)}`);
      if (validSeconds(clip.end) && clip.end > (clip.start ?? 0)) {
        params.push(`end=${Math.ceil(clip.end)}`);
      }
      params.push(
        `autoplay=${autoplay ? 1 : 0}`,
        `mute=${muted ? 1 : 0}`,
        'playsinline=1',
        'controls=0',
        'rel=0',
        'modestbranding=1',
        'iv_load_policy=3',
        'enablejsapi=1',
        'hl=fr',
        'cc_lang_pref=fr',
      );
      return `https://www.youtube-nocookie.com/embed/${id}?${params.join('&')}`;
    }
    case 'tiktok': {
      const id = resolveVideoId(clip);
      if (!id) return null;
      return `https://www.tiktok.com/player/v1/${id}?autoplay=${autoplay ? 1 : 0}&${TIKTOK_PLAYER_PARAMS}`;
    }
    case 'instagram': {
      const id = resolveVideoId(clip);
      if (!id) return null;
      const isPost = /instagram\.com\/(?:[^/]+\/)?p\//i.test(clip.url);
      return `https://www.instagram.com/${isPost ? 'p' : 'reel'}/${id}/embed/`;
    }
    case 'facebook': {
      if (!clip.url) return null;
      const href = encodeURIComponent(clip.url);
      return `https://www.facebook.com/plugins/video.php?href=${href}&show_text=false&autoplay=${autoplay ? 'true' : 'false'}${muted ? '&mute=1' : ''}`;
    }
    case 'video':
      return clip.mediaUrl ?? (VIDEO_EXT_RE.test(clip.url.split(/[?#]/)[0]) ? clip.url : null);
    case 'text':
    default:
      return null;
  }
}

/** Miniature : `clip.thumbnail`, sinon i.ytimg.com pour YouTube, sinon null. */
export function thumbnailUrl(clip: Clip): string | null {
  if (clip.thumbnail) return clip.thumbnail;
  if (clip.platform === 'youtube') {
    const id = resolveVideoId(clip);
    if (id) return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  }
  return null;
}

const LABELS: Record<Platform, string> = {
  youtube: 'YouTube',
  tiktok: 'TikTok',
  instagram: 'Instagram',
  facebook: 'Facebook',
  video: 'Vidéo',
  text: 'Texte',
};

export function platformLabel(p: Platform): string {
  return LABELS[p] ?? 'Vidéo';
}

/** Durée de l'extrait en secondes : durationSec ?? end - start (start = 0 par défaut). */
export function clipDuration(clip: Clip): number | null {
  if (typeof clip.durationSec === 'number' && Number.isFinite(clip.durationSec) && clip.durationSec > 0) {
    return clip.durationSec;
  }
  if (validSeconds(clip.end)) {
    const start = validSeconds(clip.start) ? clip.start : 0;
    const d = clip.end - start;
    return d > 0 ? d : null;
  }
  return null;
}
