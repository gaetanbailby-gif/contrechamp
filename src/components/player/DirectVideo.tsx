import { useEvent, useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { embedUrl, resolveAspect } from '@/lib/platforms';

import { EmbedFallback } from './EmbedFallback';
import { useEndOnce, useLatest } from './hooks';
import { clamp01 } from './layout';
import { PlayerChrome } from './PlayerChrome';
import { PlayerPoster } from './PlayerPoster';
import type { InnerPlayerProps } from './types';

const ERROR_MESSAGE = 'Impossible de lire ce fichier vidéo.';

/**
 * Fichier vidéo direct (MP4 / HLS) via expo-video (natif et web) : seek à
 * `start` au chargement, arrêt à `end`, sans contrôles natifs.
 */
export function DirectVideo({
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
  const uri = clip.mediaUrl ?? embedUrl(clip);
  const aspect = resolveAspect(clip);
  const start = clip.start != null && clip.start > 0 ? clip.start : 0;
  const end = clip.end != null && clip.end > start ? clip.end : undefined;

  const [initialPaused] = useState(paused);
  const [initialMuted] = useState(muted);
  const player = useVideoPlayer(uri ?? null, (p) => {
    p.loop = false;
    p.muted = initialMuted;
    p.timeUpdateEventInterval = 0.25;
    if (start > 0) p.currentTime = start;
    if (!initialPaused) p.play();
  });

  const [progress, setProgress] = useState<number | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const seekedRef = useRef(start === 0);
  const { ended, endedRef, fire, reset } = useEndOnce(onEnded);
  const onErrorRef = useLatest(onError);
  // Le lecteur est un objet natif mutable : on écrit ses propriétés (position, son) via
  // une référence, jamais sur la valeur rendue par le hook (gelée pour React Compiler).
  const playerRef = useLatest(player);

  const { status } = useEvent(player, 'statusChange', { status: player.status });

  // Erreur de lecture : état dérivé pendant le rendu (définitif), signalée une fois au parent.
  if (status === 'error' && !failed) setFailed(ERROR_MESSAGE);
  useEffect(() => {
    if (failed) onErrorRef.current?.(failed);
  }, [failed, onErrorRef]);

  useEffect(() => {
    if (status === 'readyToPlay' && !seekedRef.current) {
      seekedRef.current = true;
      const p = playerRef.current;
      if (Math.abs(p.currentTime - start) > 0.5) p.currentTime = start;
    }
  }, [status, start, playerRef]);

  useEffect(() => {
    if (paused || ended) player.pause();
    else player.play();
  }, [paused, ended, player]);

  useEffect(() => {
    playerRef.current.muted = muted;
  }, [muted, player, playerRef]);

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (currentTime > start + 0.05) setStarted(true);
    const stop = end ?? (player.duration > 0 ? player.duration : undefined);
    if (stop != null && stop > start) setProgress(clamp01((currentTime - start) / (stop - start)));
    if (end != null && currentTime >= end - 0.1 && !endedRef.current) {
      player.pause();
      setProgress(1);
      fire();
    }
  });

  useEventListener(player, 'playToEnd', () => {
    setProgress(1);
    fire();
  });

  const handleTap = useCallback(() => {
    if (endedRef.current) {
      playerRef.current.currentTime = start;
      setProgress(0);
      reset();
      if (paused) onTogglePause();
      return;
    }
    onTogglePause();
  }, [endedRef, playerRef, start, reset, paused, onTogglePause]);

  if (!uri) {
    return (
      <PlayerPoster clip={clip} width={width} height={height} aspect={aspect}>
        <EmbedFallback clip={clip} message="Aucun fichier vidéo lisible pour cet extrait." />
      </PlayerPoster>
    );
  }

  return (
    <View style={[styles.root, { width, height }]}>
      <PlayerPoster clip={clip} width={width} height={height} aspect={aspect} compact />
      {!failed && (
        <View style={[StyleSheet.absoluteFill, styles.none, !started && styles.hidden]}>
          <VideoView
            player={player}
            style={StyleSheet.absoluteFill}
            nativeControls={false}
            contentFit={aspect === '9:16' ? 'cover' : 'contain'}
            allowsPictureInPicture={false}
          />
        </View>
      )}
      {failed ? (
        <EmbedFallback clip={clip} title="Lecture impossible" />
      ) : (
        <PlayerChrome
          paused={paused}
          muted={muted}
          ended={ended}
          onTogglePause={handleTap}
          onToggleMute={onToggleMute}
          progress={progress}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { overflow: 'hidden', backgroundColor: '#000' },
  none: { pointerEvents: 'none' },
  hidden: { opacity: 0 },
});
