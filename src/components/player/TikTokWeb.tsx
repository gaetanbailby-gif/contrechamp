import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { embedUrl, resolveAspect } from '@/lib/platforms';

import { EmbedFallback } from './EmbedFallback';
import { mediaBox } from './layout';
import { PlayerChrome } from './PlayerChrome';
import { PlayerPoster } from './PlayerPoster';
import { parseTikTokMessage, tiktokCommand, type TikTokCommand } from './tiktok';
import type { InnerPlayerProps } from './types';
import { useTikTokPlayer } from './useTikTokPlayer';

/** Web : iframe du lecteur TikTok, pilotée par son API postMessage. */
export function TikTokWeb({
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
  const aspect = resolveAspect(clip) ?? '9:16';
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  // Pas de lecture automatique si le slide démarre en pause (voir TikTokNative).
  const [autoplay, setAutoplay] = useState(!paused);
  const src = useMemo(() => embedUrl(clip, { autoplay, muted }), [clip, autoplay]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = useCallback((type: TikTokCommand, value?: unknown) => {
    try {
      iframeRef.current?.contentWindow?.postMessage(tiktokCommand(type, value), '*');
    } catch {
      // iframe non prête
    }
  }, []);

  const player = useTikTokPlayer({ clip, paused, muted, onTogglePause, onEnded, onError, send });
  const { handleEvent } = player;
  if (!paused && !autoplay && !player.ready) setAutoplay(true);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const frame = iframeRef.current;
      if (!frame || e.source !== frame.contentWindow) return;
      const ev = parseTikTokMessage(e.data);
      if (ev) handleEvent(ev);
    };
    if (typeof window === 'undefined' || !window.addEventListener) return;
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [handleEvent]);

  if (!src) {
    return (
      <PlayerPoster clip={clip} width={width} height={height} aspect={aspect}>
        <EmbedFallback clip={clip} message="Identifiant de vidéo TikTok introuvable (lien court non résolu)." />
      </PlayerPoster>
    );
  }

  const box = mediaBox(aspect, width, height);

  return (
    <View style={[styles.root, { width, height }]}>
      <PlayerPoster clip={clip} width={width} height={height} aspect={aspect} compact />
      {!player.failed && (
        <iframe
          ref={iframeRef}
          src={src}
          title={clip.sourceTitle || 'Vidéo TikTok'}
          onLoad={player.handleFrameLoaded}
          allow="autoplay; encrypted-media; picture-in-picture"
          tabIndex={-1}
          style={{
            position: 'absolute',
            left: box.left,
            top: box.top,
            width: box.width,
            height: box.height,
            border: 0,
            pointerEvents: 'none',
            opacity: player.started ? 1 : 0,
            transition: 'opacity 200ms linear',
            background: '#000',
          }}
        />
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
});
