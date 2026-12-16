import { useCallback, useEffect, useRef, useState } from 'react';

import type { Clip } from '@/types/content';

import { useEndOnce, useLatest } from './hooks';
import { clamp01 } from './layout';
import { readCurrentTime, readState, type TikTokCommand, type TikTokEvent } from './tiktok';

/** Délai après le chargement de l'iframe au-delà duquel on la révèle même sans événement. */
const REVEAL_FALLBACK_MS = 1800;

interface Options {
  clip: Clip;
  paused: boolean;
  muted: boolean;
  onTogglePause(): void;
  onEnded?(): void;
  onError?(message: string): void;
  /** Envoie une commande à l'iframe (doit être sans effet si l'iframe n'est pas prête). */
  send(type: TikTokCommand, value?: unknown): void;
}

/** Logique commune (natif / web) du lecteur TikTok piloté par postMessage. */
export function useTikTokPlayer({ clip, paused, muted, onTogglePause, onEnded, onError, send }: Options) {
  const start = clip.start != null && clip.start > 0 ? clip.start : 0;
  const end = clip.end != null && clip.end > start ? clip.end : undefined;

  const sendRef = useLatest(send);
  const onErrorRef = useLatest(onError);
  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const { ended, endedRef, fire, reset } = useEndOnce(onEnded);
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pausedRef = useLatest(paused);
  const mutedRef = useLatest(muted);

  useEffect(
    () => () => {
      if (revealTimer.current) clearTimeout(revealTimer.current);
    },
    [],
  );

  const finish = useCallback(() => {
    if (endedRef.current) return;
    sendRef.current('pause');
    setProgress((p) => (p == null ? p : 1));
    fire();
  }, [endedRef, sendRef, fire]);

  const handleEvent = useCallback(
    (ev: TikTokEvent) => {
      switch (ev.type) {
        case 'onPlayerReady': {
          setReady(true);
          const s = sendRef.current;
          s(mutedRef.current ? 'mute' : 'unMute');
          if (start > 0) s('seekTo', start);
          s(pausedRef.current ? 'pause' : 'play');
          break;
        }
        case 'onStateChange': {
          const st = readState(ev.value);
          if (st === 1) setStarted(true);
          else if (st === 0) finish();
          break;
        }
        case 'onCurrentTime': {
          const info = readCurrentTime(ev.value);
          if (!info) break;
          const stop = end ?? info.duration;
          if (stop != null && stop > start) {
            setProgress(clamp01((info.currentTime - start) / (stop - start)));
          }
          if (info.currentTime > start + 0.05) setStarted(true);
          if (end != null && info.currentTime >= end - 0.15) finish();
          break;
        }
        case 'onError': {
          const message = 'Lecture intégrée impossible.';
          setFailed(message);
          onErrorRef.current?.(message);
          break;
        }
        default:
          break;
      }
    },
    [sendRef, mutedRef, pausedRef, start, end, finish, onErrorRef],
  );

  /** L'iframe a fini de charger : révéler après un court délai, même sans API. */
  const handleFrameLoaded = useCallback(() => {
    // Applique tout de suite son / pause demandés, sans attendre onPlayerReady
    // (sans effet si le lecteur n'écoute pas encore).
    const s = sendRef.current;
    if (mutedRef.current) s('mute');
    if (pausedRef.current) s('pause');
    if (revealTimer.current) clearTimeout(revealTimer.current);
    revealTimer.current = setTimeout(() => setStarted(true), REVEAL_FALLBACK_MS);
  }, [sendRef, mutedRef, pausedRef]);

  useEffect(() => {
    if (!ready) return;
    sendRef.current(paused || ended ? 'pause' : 'play');
  }, [ready, paused, ended, sendRef]);

  useEffect(() => {
    if (!ready) return;
    sendRef.current(muted ? 'mute' : 'unMute');
  }, [ready, muted, sendRef]);

  const handleTap = useCallback(() => {
    if (endedRef.current) {
      sendRef.current('seekTo', start);
      setProgress(0);
      reset();
      if (paused) onTogglePause();
      return;
    }
    onTogglePause();
  }, [endedRef, sendRef, start, reset, paused, onTogglePause]);

  return { ready, started, progress, failed, ended, handleEvent, handleFrameLoaded, handleTap };
}
