import { useCallback, useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { colors, space, type } from '@/theme/tokens';
import type { Clip } from '@/types/content';

import { useEndOnce } from './hooks';
import { PlayerChrome, PROGRESS_HEIGHT, TOP_OVERLAY_SPACE } from './PlayerChrome';

export const DEFAULT_TEXT_DURATION_SEC = 12;

export interface TextClipCardProps {
  clip: Clip;
  width: number;
  height: number;
  /** Le minuteur avance (slide actif et non en pause). */
  running: boolean;
  /** Pour l'icône de pause ; défaut : !running. */
  paused?: boolean;
  onTogglePause?(): void;
  onEnded?(): void;
}

function sourceDate(iso: string): string {
  // Aide locale minimale (format.ts appartient à un autre module) : '2026-12-12' → '12/12/2026'.
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** Taille de police adaptée à la longueur du texte et à la place disponible. */
function pickFont(text: string, width: number, availableHeight: number) {
  const sizes = [30, 26, 23, 20, 18, 16];
  const textWidth = Math.max(160, width - space.xl * 2);
  for (const fontSize of sizes) {
    const lineHeight = Math.round(fontSize * 1.28);
    const charsPerLine = Math.max(8, Math.floor(textWidth / (fontSize * 0.53)));
    const lines = Math.ceil((text.length / charsPerLine) * 1.12) + 1;
    if (lines * lineHeight <= availableHeight) return { fontSize, lineHeight, numberOfLines: undefined };
  }
  const fontSize = 15;
  const lineHeight = 20;
  return { fontSize, lineHeight, numberOfLines: Math.max(3, Math.floor(availableHeight / lineHeight)) };
}

/**
 * Carte typographique plein écran pour les extraits `text` (citation de
 * programme, communiqué…). Minuteur de `durationSec` (défaut 12 s) qui
 * respecte la pause et appelle onEnded une seule fois.
 */
export function TextClipCard({
  clip,
  width,
  height,
  running,
  paused,
  onTogglePause,
  onEnded,
}: TextClipCardProps) {
  const text = (clip.text ?? clip.quote ?? clip.summary ?? '').trim();
  const totalMs =
    (clip.durationSec != null && clip.durationSec > 0 ? clip.durationSec : DEFAULT_TEXT_DURATION_SEC) * 1000;

  const [progress] = useState(() => new Animated.Value(0));
  const { ended, endedRef, fire, reset } = useEndOnce(onEnded);

  useEffect(() => {
    if (!running || ended) return;
    let anim: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    progress.stopAnimation((value) => {
      if (cancelled) return;
      const v = Number.isFinite(value) ? value : 0;
      anim = Animated.timing(progress, {
        toValue: 1,
        duration: Math.max(0, (1 - v) * totalMs),
        easing: Easing.linear,
        useNativeDriver: false,
      });
      anim.start(({ finished }) => {
        if (finished) fire();
      });
    });
    return () => {
      cancelled = true;
      anim?.stop();
      progress.stopAnimation();
    };
  }, [running, ended, progress, totalMs, fire]);

  const handleTap = useCallback(() => {
    if (endedRef.current) {
      progress.setValue(0);
      reset();
      if (paused ?? !running) onTogglePause?.();
      return;
    }
    onTogglePause?.();
  }, [endedRef, progress, reset, paused, running, onTogglePause]);

  // Zone de texte : sous l'overlay de la question, au-dessus du bas (~35 %) réservé.
  const top = TOP_OVERLAY_SPACE + space.xl;
  const bottomReserved = Math.round(height * 0.35);
  const available = Math.max(120, height - top - bottomReserved - 72);
  const font = pickFont(text, width, available);
  const date = sourceDate(clip.publishedAt);

  const barWidth = progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });

  return (
    <View style={[styles.root, { width, height }]}>
      <View style={[styles.content, { top, bottom: bottomReserved }]}>
        <Text style={styles.quoteMark} accessible={false}>
          «
        </Text>
        <Text
          style={[styles.quote, { fontSize: font.fontSize, lineHeight: font.lineHeight }]}
          numberOfLines={font.numberOfLines}
          accessibilityRole="text"
        >
          {text}
        </Text>
        <View style={styles.rule} />
        <Text style={styles.source} numberOfLines={2}>
          {clip.sourceName}
          {date ? ` · ${date}` : ''}
        </Text>
        {clip.sourceTitle ? (
          <Text style={styles.sourceTitle} numberOfLines={1}>
            {clip.sourceTitle}
          </Text>
        ) : null}
      </View>

      {onTogglePause ? (
        <PlayerChrome
          paused={paused ?? !running}
          muted={false}
          ended={ended}
          onTogglePause={handleTap}
          showCenterIcon={ended || (paused ?? false)}
        />
      ) : null}

      <View style={styles.track}>
        <Animated.View style={[styles.fill, { width: barWidth }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.bg, overflow: 'hidden' },
  content: {
    position: 'absolute',
    left: space.xl,
    right: space.xl + space.xxxl,
    justifyContent: 'center',
    pointerEvents: 'none',
  },
  quoteMark: {
    fontSize: 72,
    lineHeight: 72,
    fontWeight: '800',
    color: colors.textFaint,
    marginBottom: -space.md,
    marginLeft: -space.xs,
  },
  quote: {
    ...type.display,
    color: colors.text,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  rule: {
    width: 32,
    height: 2,
    backgroundColor: colors.borderStrong,
    marginTop: space.xl,
    marginBottom: space.md,
  },
  source: { ...type.bodyStrong, color: colors.textDim },
  sourceTitle: { ...type.caption, color: colors.textFaint, marginTop: space.xxs },
  track: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: PROGRESS_HEIGHT,
    backgroundColor: 'rgba(255,255,255,0.18)',
    pointerEvents: 'none',
  },
  fill: { height: '100%', backgroundColor: colors.text },
});
