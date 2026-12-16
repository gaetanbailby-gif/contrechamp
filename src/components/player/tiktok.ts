/**
 * Lecteur intégré TikTok (https://www.tiktok.com/player/v1/<id>) : protocole
 * postMessage, partagé entre la WebView native et l'iframe web.
 *
 * Messages (objets JS, marqués `'x-tiktok-player': true`) :
 *  - commandes envoyées à l'iframe : { type: 'play' | 'pause' | 'mute' | 'unMute' | 'seekTo', value? }
 *  - événements reçus : onPlayerReady, onStateChange (value : -1 non démarré,
 *    0 terminé, 1 lecture, 2 pause, 3 chargement), onCurrentTime
 *    (value : { currentTime, duration }), onMute, onVolumeChange, onError.
 * Le format exact n'a pas pu être vérifié ici (documentation injoignable) :
 * le code tolère les variantes (chaînes JSON, champs absents) et la vidéo
 * reste lisible même si aucun événement n'arrive (autoplay=1).
 */

export type TikTokCommand = 'play' | 'pause' | 'mute' | 'unMute' | 'seekTo';

export interface TikTokEvent {
  type: string;
  value?: unknown;
}

/** Normalise un message reçu ; null s'il ne vient pas du lecteur TikTok. */
export function parseTikTokMessage(data: unknown): TikTokEvent | null {
  let d: unknown = data;
  if (typeof d === 'string') {
    try {
      d = JSON.parse(d);
    } catch {
      return null;
    }
  }
  if (!d || typeof d !== 'object') return null;
  const o = d as Record<string, unknown>;
  if (!o['x-tiktok-player'] || typeof o.type !== 'string') return null;
  return { type: o.type, value: o.value };
}

export function tiktokCommand(type: TikTokCommand, value?: unknown): Record<string, unknown> {
  const msg: Record<string, unknown> = { type, 'x-tiktok-player': true };
  if (value !== undefined) msg.value = value;
  return msg;
}

/** Extrait { currentTime, duration } d'un événement onCurrentTime. */
export function readCurrentTime(value: unknown): { currentTime: number; duration?: number } | null {
  if (typeof value === 'number' && Number.isFinite(value)) return { currentTime: value };
  if (value && typeof value === 'object') {
    const v = value as Record<string, unknown>;
    const ct = Number(v.currentTime);
    if (!Number.isFinite(ct)) return null;
    const du = Number(v.duration);
    return { currentTime: ct, duration: Number.isFinite(du) && du > 0 ? du : undefined };
  }
  return null;
}

/** Valeur numérique d'un onStateChange (-1, 0, 1, 2, 3) ou null. */
export function readState(value: unknown): number | null {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return Number(value);
  if (value && typeof value === 'object' && 'state' in value) {
    return readState((value as { state: unknown }).state);
  }
  return null;
}

/** Origine utilisée comme baseUrl de la page HTML qui enveloppe l'iframe (natif). */
export const EMBED_BASE_URL = 'https://contrechamp.app/';

/**
 * Page HTML minimale contenant l'iframe TikTok en « cover » (9:16 remplit
 * la WebView) et un pont postMessage vers React Native.
 */
export function tiktokWrapperHtml(src: string, fit: 'cover' | 'contain'): string {
  const size =
    fit === 'cover'
      ? 'width:max(100vw, calc(100vh * 9 / 16));height:max(100vh, calc(100vw * 16 / 9));'
      : 'width:min(100vw, calc(100vh * 9 / 16));height:min(100vh, calc(100vw * 16 / 9));';
  const safeSrc = src.replace(/"/g, '&quot;');
  return `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#000;}
iframe{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);border:0;${size}}
</style>
</head><body>
<iframe id="tt" src="${safeSrc}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
<script>
(function(){
  var f = document.getElementById('tt');
  function send(o){ try { window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch (e) {} }
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (_) { return; } }
    if (!d || !d['x-tiktok-player']) return;
    send({ bridge: 'tiktok', type: d.type, value: d.value });
  });
  window.__ttCommand = function (type, value) {
    try {
      var m = { type: type, 'x-tiktok-player': true };
      if (value !== undefined && value !== null) m.value = value;
      f.contentWindow.postMessage(m, '*');
    } catch (e) {}
  };
  f.addEventListener('load', function () { send({ bridge: 'frame', type: 'loaded' }); });
})();
true;
</script>
</body></html>`;
}
