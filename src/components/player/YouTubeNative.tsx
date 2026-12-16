import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import YoutubePlayer, {
  type InitialPlayerParams,
  type PLAYER_STATES,
  type YoutubeIframeRef,
} from 'react-native-youtube-iframe';

import { resolveAspect, resolveVideoId } from '@/lib/platforms';

import { EmbedFallback } from './EmbedFallback';
import { useEndOnce, useLatest } from './hooks';
import { clamp01, mediaBox, youtubeFrame } from './layout';
import { PlayerChrome } from './PlayerChrome';
import { PlayerPoster } from './PlayerPoster';
import type { InnerPlayerProps } from './types';

const POLL_MS = 500;
/** Sans « playerReady » au bout de ce délai : carte de repli. */
const READY_TIMEOUT_MS = 15000;

function errorMessage(code: string | undefined): string {
  switch (code) {
    case 'embed_not_allowed':
      return 'Intégration refusée par l’auteur de la vidéo.';
    case 'video_not_found':
      return 'Vidéo introuvable ou privée.';
    case 'HTML5_error':
      return 'Erreur du lecteur vidéo.';
    case 'invalid_parameter':
      return 'Paramètres de lecture invalides.';
    default:
      return 'Lecture intégrée impossible.';
  }
}

/**
 * YouTube natif via react-native-youtube-iframe (WebView). La WebView est
 * enveloppée dans une vue pointerEvents: 'none' : les gestes vont aux pagers
 * parents, le tap est géré par PlayerChrome.
 */
export function YouTubeNative({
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
  const videoId = resolveVideoId(clip);
  const aspect = resolveAspect(clip) ?? '16:9';
  const start = clip.start != null && clip.start > 0 ? Math.floor(clip.start) : 0;
  const end = clip.end != null && clip.end > start ? clip.end : undefined;

  const playerRef = useRef<YoutubeIframeRef | null>(null);
  const [ready, setReady] = useState(false);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const { ended, endedRef, fire: fireEnded, reset: resetEnded } = useEndOnce(onEnded);
  const onErrorRef = useLatest(onError);
  const durationRef = useRef<number | null>(null);
  const pollBusy = useRef(false);

  // Paramètres figés au montage (la bibliothèque ne les relit pas ensuite).
  const [initialParams] = useState(() => {
    const p: InitialPlayerParams & { modestbranding: boolean } = {
      start,
      end: end != null ? Math.ceil(end) : undefined,
      controls: false,
      modestbranding: true,
      rel: false,
      iv_load_policy: 3,
      preventFullScreen: true,
      playerLang: 'fr',
      cc_lang_pref: 'fr',
    };
    return p;
  });
  const [webViewProps] = useState(() => ({
    allowsInlineMediaPlayback: true,
    mediaPlaybackRequiresUserAction: false,
    scrollEnabled: false,
    bounces: false,
    overScrollMode: 'never' as const,
    allowsLinkPreview: false,
    allowsFullscreenVideo: false,
    setBuiltInZoomControls: false,
    style: styles.webView,
  }));

  const fail = useCallback(
    (message: string) => {
      setFailed(message);
      onErrorRef.current?.(message);
    },
    [onErrorRef],
  );

  // Délai de garde : page du lecteur injoignable, etc.
  useEffect(() => {
    if (ready || failed) return;
    const t = setTimeout(() => fail('Le lecteur YouTube ne répond pas.'), READY_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [ready, failed, fail]);

  const playing = ready && !paused && !ended && !failed;

  // Suivi de la position (barre de progression + arrêt fiable à `end`).
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      const player = playerRef.current;
      if (!player || pollBusy.current) return;
      pollBusy.current = true;
      // Durée inconnue au moment de onReady (métadonnées pas encore chargées) : on la redemande.
      if (end == null && durationRef.current == null) {
        player
          .getDuration()
          .then((d) => {
            if (typeof d === 'number' && d > 0) durationRef.current = d;
          })
          .catch(() => {});
      }
      player
        .getCurrentTime()
        .then((t) => {
          pollBusy.current = false;
          if (typeof t !== 'number' || !Number.isFinite(t)) return;
          const stop = end ?? durationRef.current ?? undefined;
          if (stop != null && stop > start) {
            setProgress(clamp01((t - start) / (stop - start)));
          }
          if (end != null && t >= end - 0.15) {
            setProgress(1);
            fireEnded();
          }
        })
        .catch(() => {
          pollBusy.current = false;
        });
    }, POLL_MS);
    return () => clearInterval(id);
  }, [playing, start, end, fireEnded]);

  const onReady = useCallback(() => {
    setReady(true);
    if (end == null) {
      playerRef.current
        ?.getDuration()
        .then((d) => {
          if (typeof d === 'number' && d > 0) durationRef.current = d;
        })
        .catch(() => {});
    }
  }, [end]);

  const onChangeState = useCallback(
    (state: PLAYER_STATES) => {
      if (state === 'playing') setStarted(true);
      if (state === 'ended') {
        setProgress(1);
        fireEnded();
      }
    },
    [fireEnded],
  );

  const handleError = useCallback((code: string) => fail(errorMessage(code)), [fail]);

  const restart = useCallback(() => {
    playerRef.current?.seekTo(start, true);
    setProgress(0);
    resetEnded();
  }, [start, resetEnded]);

  const handleTap = useCallback(() => {
    if (endedRef.current) {
      restart();
      if (paused) onTogglePause();
      return;
    }
    onTogglePause();
  }, [endedRef, restart, paused, onTogglePause]);

  if (!videoId) {
    return (
      <PlayerPoster clip={clip} width={width} height={height} aspect={aspect}>
        <EmbedFallback clip={clip} message="Identifiant de vidéo YouTube introuvable." />
      </PlayerPoster>
    );
  }

  const box = mediaBox(aspect, width, height);
  const frame = youtubeFrame(box, aspect);

  return (
    <View style={[styles.root, { width, height }]}>
      {/* Fond : miniature floutée (et poster tant que la lecture n'a pas commencé). */}
      <PlayerPoster clip={clip} width={width} height={height} aspect={aspect} compact />

      {!failed && (
        <View
          style={[
            styles.frame,
            { left: frame.left, top: frame.top, width: frame.width, height: frame.height },
            !started && styles.hidden,
          ]}
        >
          <YoutubePlayer
            ref={playerRef}
            height={frame.height}
            width={frame.width}
            videoId={videoId}
            play={!paused && !ended}
            mute={muted}
            initialPlayerParams={initialParams}
            webViewProps={webViewProps}
            webViewStyle={styles.webView}
            onReady={onReady}
            onChangeState={onChangeState}
            onError={handleError}
          />
        </View>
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
  root: { overflow: 'hidden', backgroundColor: 'transparent' },
  frame: {
    position: 'absolute',
    overflow: 'hidden',
    backgroundColor: 'transparent',
    pointerEvents: 'none',
  },
  // Le lecteur reste monté (il charge) mais invisible jusqu'à la lecture,
  // pour masquer l'interface de chargement de YouTube derrière la miniature.
  hidden: { opacity: 0 },
  webView: { backgroundColor: 'transparent' },
});
