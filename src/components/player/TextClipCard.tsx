import { useCallback, useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { colors, space, type } from '@/theme/tokens';
import type { Clip } from '@/types/content';

import { useEndOnce } from './hooks';
import { useOverlayInsets } from './overlayInsets';
import { PlayerChrome, PROGRESS_HEIGHT } from './PlayerChrome';

export const DEFAULT_TEXT_DURATION_SEC = 12;
/** Filet vertical (2) + retrait du texte. */
const RULE_PAD = 2 + space.lg;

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

const FONT_STEPS = [30, 26, 23, 20, 18, 16, 15, 13];
const lineHeightOf = (fontSize: number) => Math.round(fontSize * 1.28);

/** Première taille estimée (affinée ensuite par la mesure réelle du texte). */
function estimateStep(text: string, textWidth: number, availableHeight: number): number {
  for (let i = 0; i < FONT_STEPS.length; i++) {
    const fontSize = FONT_STEPS[i];
    const charsPerLine = Math.max(8, Math.floor(textWidth / (fontSize * 0.55)));
    const lines = Math.ceil((text.length / charsPerLine) * 1.12) + 1;
    if (lines * lineHeightOf(fontSize) <= availableHeight) return i;
  }
  return FONT_STEPS.length - 1;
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

  // Zone de texte : entre le bloc question (haut) et le bloc candidat (bas) de
  // l'overlay, mesurés par le slide. La source n'est pas répétée ici : l'overlay
  // l'affiche déjà sous le nom du candidat.
  const insets = useOverlayInsets(height);
  const top = insets.top + space.lg;
  // Deux zones possibles : pleine largeur au-dessus de tout le bloc du bas, ou
  // plus haute mais à gauche de la colonne d'actions ; on garde la plus grande.
  const fullWidth = Math.max(120, width - space.xl * 2 - RULE_PAD);
  const fullHeight = height - top - (insets.bottom + space.lg);
  const sideRight = insets.railWidth ?? 0;
  const sideWidth = Math.max(120, width - space.xl - sideRight - RULE_PAD);
  const sideHeight = insets.infoBottom != null ? height - top - (insets.infoBottom + space.lg) : -1;
  const useSide = sideHeight > 0 && sideWidth * sideHeight > fullWidth * Math.max(0, fullHeight) * 1.1;
  const bottom = useSide ? insets.infoBottom! + space.lg : insets.bottom + space.lg;
  const right = useSide ? sideRight : space.xl;
  const available = Math.max(40, height - top - bottom);
  const textWidth = useSide ? sideWidth : fullWidth;
  const fitKey = `${text.length}|${available}|${textWidth}`;
  const [fit, setFit] = useState(() => ({ key: fitKey, step: estimateStep(text, textWidth, available) }));
  if (fit.key !== fitKey) setFit({ key: fitKey, step: estimateStep(text, textWidth, available) });
  const step = fit.key === fitKey ? fit.step : estimateStep(text, textWidth, available);
  const fontSize = FONT_STEPS[step];
  const lineHeight = lineHeightOf(fontSize);
  const last = step === FONT_STEPS.length - 1;
  const numberOfLines = last ? Math.max(1, Math.floor(available / lineHeight)) : undefined;

  // Texte mesuré plus haut que la zone : taille inférieure (jusqu'à la plus petite, puis coupe « … »).
  const onQuoteLayout = (e: LayoutChangeEvent) => {
    if (last) return;
    if (e.nativeEvent.layout.height > available + 1) {
      setFit((f) => (f.key === fitKey && f.step === step ? { key: fitKey, step: step + 1 } : f));
    }
  };

  const barWidth = progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });

  return (
    <View style={[styles.root, { width, height }]}>
      <View style={[styles.content, { top, bottom, right }]}>
        <View style={styles.quoteBlock}>
          <Text
            style={[styles.quote, { fontSize, lineHeight }]}
            numberOfLines={numberOfLines}
            onLayout={onQuoteLayout}
            accessibilityRole="text"
          >
            {text}
          </Text>
        </View>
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
    justifyContent: 'center',
    overflow: 'hidden',
    pointerEvents: 'none',
  },
  // Filet fin à gauche de la citation (plutôt qu'un guillemet géant, qui
  // ressemblait à un chevron « précédent »).
  quoteBlock: {
    borderLeftWidth: 2,
    borderLeftColor: colors.borderStrong,
    paddingLeft: space.lg,
  },
  quote: {
    ...type.display,
    color: colors.text,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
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
