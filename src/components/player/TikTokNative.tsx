import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { embedUrl, resolveAspect } from '@/lib/platforms';

import { EmbedFallback } from './EmbedFallback';
import { PlayerChrome } from './PlayerChrome';
import { PlayerPoster } from './PlayerPoster';
import { EMBED_BASE_URL, parseTikTokMessage, tiktokWrapperHtml, type TikTokCommand } from './tiktok';
import type { InnerPlayerProps } from './types';
import { useTikTokPlayer } from './useTikTokPlayer';

/**
 * TikTok natif : WebView chargeant une page HTML qui enveloppe l'iframe du
 * lecteur officiel (https://www.tiktok.com/player/v1/<id>). Commandes via
 * injectJavaScript, événements relayés par window.ReactNativeWebView.
 */
export function TikTokNative({
  clip,
  paused,
  muted,
  width,
  height,
  onTogglePause,
  onToggleMute,
  onEnded,
  onError,
}: InnerPlayerProps) {
  // Pas de lecture automatique (donc pas de son) si le slide démarre en pause. TikTok ne
  // documente pas de paramètre d'URL « muet » : le son est coupé via le pont dès le chargement.
  const [autoplay, setAutoplay] = useState(!paused);
  const src = useMemo(() => embedUrl(clip, { autoplay, muted }), [clip, autoplay]); // eslint-disable-line react-hooks/exhaustive-deps
  const aspect = resolveAspect(clip) ?? '9:16';
  const webRef = useRef<ComponentRef<typeof WebView>>(null);

  const send = useCallback((type: TikTokCommand, value?: unknown) => {
    const arg = value === undefined ? 'undefined' : JSON.stringify(value);
    webRef.current?.injectJavaScript(
      `window.__ttCommand && window.__ttCommand(${JSON.stringify(type)}, ${arg}); true;`,
    );
  }, []);

  const player = useTikTokPlayer({ clip, paused, muted, onTogglePause, onEnded, onError, send });
  const { handleEvent, handleFrameLoaded } = player;

  // Lecture demandée avant que l'API réponde : on recharge une fois avec autoplay=1
  // (sinon, sans pont fonctionnel, la vidéo ne pourrait jamais démarrer).
  if (!paused && !autoplay && !player.ready) setAutoplay(true);

  // HTML figé (hors bascule autoplay ci-dessus) : le recharger relancerait la vidéo.
  const source = useMemo(
    () =>
      src ? { html: tiktokWrapperHtml(src, aspect === '9:16' ? 'cover' : 'contain'), baseUrl: EMBED_BASE_URL } : null,
    [src, aspect],
  );

  const onMessage = useCallback(
    (e: WebViewMessageEvent) => {
      let data: unknown;
      try {
        data = JSON.parse(e.nativeEvent.data);
      } catch {
        return;
      }
      if (!data || typeof data !== 'object') return;
      const msg = data as { bridge?: string; type?: string; value?: unknown };
      if (msg.bridge === 'frame' && msg.type === 'loaded') {
        handleFrameLoaded();
        return;
      }
      if (msg.bridge === 'tiktok') {
        const ev = parseTikTokMessage({ 'x-tiktok-player': true, type: msg.type, value: msg.value });
        if (ev) handleEvent(ev);
      }
    },
    [handleEvent, handleFrameLoaded],
  );

  // Navigation du cadre principal : seule la page d'enveloppe est autorisée.
  const onShouldStart = useCallback((req: ShouldStartLoadRequest) => {
    if (!req.isTopFrame) return true;
    return req.url === 'about:blank' || req.url.startsWith(EMBED_BASE_URL);
  }, []);

  if (!source) {
    return (
      <PlayerPoster clip={clip} width={width} height={height} aspect={aspect}>
        <EmbedFallback clip={clip} message="Identifiant de vidéo TikTok introuvable (lien court non résolu)." />
      </PlayerPoster>
    );
  }

  return (
    <View style={[styles.root, { width, height }]}>
      <PlayerPoster clip={clip} width={width} height={height} aspect={aspect} compact />
      {!player.failed && (
        <View style={[StyleSheet.absoluteFill, styles.none, !player.started && styles.hidden]}>
          <WebView
            ref={webRef}
            source={source}
            originWhitelist={['*']}
            onMessage={onMessage}
            onShouldStartLoadWithRequest={onShouldStart}
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            allowsFullscreenVideo={false}
            allowsLinkPreview={false}
            scrollEnabled={false}
            bounces={false}
            overScrollMode="never"
            javaScriptEnabled
            style={styles.webView}
            containerStyle={styles.webView}
          />
        </View>
      )}
      {player.failed ? (
        <EmbedFallback clip={clip} />
      ) : (
        <PlayerChrome
          paused={paused}
          muted={muted}
          ended={player.ended}
          onTogglePause={player.handleTap}
          onToggleMute={onToggleMute}
          progress={player.started ? player.progress : null}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { overflow: 'hidden', backgroundColor: '#000' },
  none: { pointerEvents: 'none' },
  hidden: { opacity: 0 },
  webView: { flex: 1, backgroundColor: '#000' },
});
