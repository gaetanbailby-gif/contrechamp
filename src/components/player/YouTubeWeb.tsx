import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { embedUrl, resolveAspect } from '@/lib/platforms';

import { EmbedFallback } from './EmbedFallback';
import { useEndOnce, useLatest } from './hooks';
import { clamp01, mediaBox } from './layout';
import { PlayerChrome } from './PlayerChrome';
import { PlayerPoster } from './PlayerPoster';
import type { InnerPlayerProps } from './types';

/** Délai après chargement au-delà duquel l'iframe est révélée même sans événement. */
const REVEAL_FALLBACK_MS = 2500;

type YTCommand = 'playVideo' | 'pauseVideo' | 'mute' | 'unMute' | 'seekTo' | 'addEventListener';

function errorMessage(code: unknown): string {
  switch (Number(code)) {
    case 101:
    case 150:
    case 153:
      return 'Intégration refusée par l’auteur de la vidéo.';
    case 100:
      return 'Vidéo introuvable ou privée.';
    default:
      return 'Lecture intégrée impossible.';
  }
}

/**
 * Web : iframe youtube-nocookie pilotée par postMessage (protocole de
 * l'IFrame API : 'listening' puis messages 'infoDelivery' / 'onStateChange').
 * L'iframe a pointer-events: none ; le tap est géré par PlayerChrome.
 */
export function YouTubeWeb({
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
  const aspect = resolveAspect(clip) ?? '16:9';
  const start = clip.start != null && clip.start > 0 ? Math.floor(clip.start) : 0;
  const end = clip.end != null && clip.end > start ? clip.end : undefined;

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [src] = useState(() => {
    const base = embedUrl(clip, { autoplay: true, muted });
    if (!base) return null;
    const origin = typeof window !== 'undefined' ? (window.location?.origin ?? '') : '';
    return origin ? `${base}&origin=${encodeURIComponent(origin)}` : base;
  });

  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const { ended, endedRef, fire, reset } = useEndOnce(onEnded);
  const onErrorRef = useLatest(onError);
  const durationRef = useRef<number | null>(null);
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const post = useCallback((message: Record<string, unknown>) => {
    try {
      iframeRef.current?.contentWindow?.postMessage(JSON.stringify(message), '*');
    } catch {
      // iframe non prête
    }
  }, []);

  const command = useCallback(
    (func: YTCommand, args: unknown[] = []) => post({ event: 'command', func, args }),
    [post],
  );

  const finish = useCallback(() => {
    if (endedRef.current) return;
    command('pauseVideo');
    setProgress((p) => (p == null ? p : 1));
    fire();
  }, [endedRef, command, fire]);

  // Réception des messages du lecteur.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const frame = iframeRef.current;
      if (!frame || e.source !== frame.contentWindow) return;
      let data: unknown = e.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (!data || typeof data !== 'object') return;
      const msg = data as { event?: string; info?: unknown };
      switch (msg.event) {
        case 'onReady':
          setReady(true);
          break;
        case 'initialDelivery':
        case 'infoDelivery': {
          const info = (msg.info ?? {}) as Record<string, unknown>;
          if (typeof info.duration === 'number' && info.duration > 0) durationRef.current = info.duration;
          if (typeof info.playerState === 'number') {
            if (info.playerState === 1) setStarted(true);
            if (info.playerState === 0) finish();
          }
          if (typeof info.currentTime === 'number') {
            const t = info.currentTime;
            const stop = end ?? durationRef.current ?? undefined;
            if (stop != null && stop > start) setProgress(clamp01((t - start) / (stop - start)));
            if (end != null && t >= end - 0.15) finish();
          }
          break;
        }
        case 'onStateChange':
          if (msg.info === 1) setStarted(true);
          if (msg.info === 0) finish();
          break;
        case 'onError': {
          const message = errorMessage(msg.info);
          setFailed(message);
          onErrorRef.current?.(message);
          break;
        }
        default:
          break;
      }
    };
    if (typeof window === 'undefined' || !window.addEventListener) return;
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [start, end, finish, onErrorRef]);

  // Poignée de main : 'listening' répété jusqu'à 'onReady'.
  const handleLoad = useCallback(() => {
    if (revealTimer.current) clearTimeout(revealTimer.current);
    revealTimer.current = setTimeout(() => setStarted(true), REVEAL_FALLBACK_MS);
    post({ event: 'listening', id: `contrechamp-${clip.id}`, channel: 'widget' });
  }, [post, clip.id]);

  useEffect(() => {
    if (ready) return;
    let tries = 0;
    const id = setInterval(() => {
      tries += 1;
      if (tries > 40) {
        clearInterval(id);
        return;
      }
      post({ event: 'listening', id: `contrechamp-${clip.id}`, channel: 'widget' });
    }, 500);
    return () => clearInterval(id);
  }, [ready, post, clip.id]);

  useEffect(
    () => () => {
      if (revealTimer.current) clearTimeout(revealTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!ready) return;
    command('addEventListener', ['onStateChange']);
    command('addEventListener', ['onError']);
  }, [ready, command]);

  useEffect(() => {
    if (!ready) return;
    command(paused || ended ? 'pauseVideo' : 'playVideo');
  }, [ready, paused, ended, command]);

  useEffect(() => {
    if (!ready) return;
    command(muted ? 'mute' : 'unMute');
  }, [ready, muted, command]);

  const handleTap = useCallback(() => {
    if (endedRef.current) {
      command('seekTo', [start, true]);
      setProgress(0);
      reset();
      if (paused) onTogglePause();
      return;
    }
    onTogglePause();
  }, [endedRef, command, start, reset, paused, onTogglePause]);

  if (!src) {
    return (
      <PlayerPoster clip={clip} width={width} height={height} aspect={aspect}>
        <EmbedFallback clip={clip} message="Identifiant de vidéo YouTube introuvable." />
      </PlayerPoster>
    );
  }

  const box = mediaBox(aspect, width, height);

  return (
    <View style={[styles.root, { width, height }]}>
      <PlayerPoster clip={clip} width={width} height={height} aspect={aspect} compact />
      {!failed && (
        <iframe
          ref={iframeRef}
          src={src}
          title={clip.sourceTitle || 'Vidéo YouTube'}
          onLoad={handleLoad}
          allow="autoplay; encrypted-media; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          tabIndex={-1}
          style={{
            position: 'absolute',
            left: box.left,
            top: box.top,
            width: box.width,
            height: box.height,
            border: 0,
            pointerEvents: 'none',
            opacity: started ? 1 : 0,
            transition: 'opacity 200ms linear',
            background: 'transparent',
          }}
        />
      )}
      {failed ? (
        <EmbedFallback clip={clip} />
      ) : (
        <PlayerChrome
          paused={paused}
          muted={muted}
          ended={ended}
          onTogglePause={handleTap}
          onToggleMute={onToggleMute}
          progress={started ? progress : null}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { overflow: 'hidden', backgroundColor: '#000' },
});
