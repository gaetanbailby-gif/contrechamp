import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, HIT, radius, space, type } from '@/theme/tokens';

import { clamp01 } from './layout';
import { DEFAULT_OVERLAY_TOP, useMuteTop } from './overlayInsets';

/** Hauteur réservée par défaut en haut du slide à l'overlay de la question (avant mesure). */
export const TOP_OVERLAY_SPACE = DEFAULT_OVERLAY_TOP;
/** Position verticale par défaut du bouton son ; la valeur réelle suit l'overlay mesuré. */
export const MUTE_TOP = TOP_OVERLAY_SPACE + space.sm;
export const PROGRESS_HEIGHT = 3;

export interface PlayerChromeProps {
  paused: boolean;
  muted: boolean;
  /** Tap n'importe où sur le média. */
  onTogglePause(): void;
  /** Absent → pas de bouton son (plateformes sans contrôle du son). */
  onToggleMute?(): void;
  /** 0..1 ; null/undefined → pas de barre. */
  progress?: number | null;
  /** Icône centrale : défaut = paused. */
  showCenterIcon?: boolean;
  /** Extrait terminé : icône « revoir » au lieu de « lecture ». */
  ended?: boolean;
  /** Son coupé → pastille « Activer le son » bien visible (défaut : sur le web, où l'autoplay impose le son coupé). */
  emphasizeUnmute?: boolean;
  /** Désactive le calque de tap (ex. carte de repli avec boutons). */
  tapDisabled?: boolean;
  children?: ReactNode;
}

/**
 * Calque de contrôles posé au-dessus du média :
 *  - un Pressable transparent plein cadre (tap → pause / lecture), qui ne
 *    capte que les taps : les swipes passent aux FlatList parentes ;
 *  - icône lecture centrale quand en pause ;
 *  - bouton son en haut à droite (sous la zone de la question) ;
 *  - fine barre de progression en bas.
 * Le bas (~35 %) et la colonne de droite restent visuellement libres pour
 * l'overlay du slide, rendu par-dessus ce composant.
 */
export function PlayerChrome({
  paused,
  muted,
  onTogglePause,
  onToggleMute,
  progress,
  showCenterIcon,
  ended = false,
  emphasizeUnmute = Platform.OS === 'web',
  tapDisabled = false,
  children,
}: PlayerChromeProps) {
  const centerIcon = showCenterIcon ?? (paused || ended);
  const muteTop = useMuteTop();

  return (
    <View style={[StyleSheet.absoluteFill, styles.boxNone]}>
      {!tapDisabled && (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onTogglePause}
          accessibilityRole="button"
          accessibilityLabel={ended ? 'Revoir l’extrait' : paused ? 'Lire' : 'Mettre en pause'}
        />
      )}

      {centerIcon && (
        <View style={[StyleSheet.absoluteFill, styles.center, styles.none]}>
          <View style={styles.playBadge}>
            <Ionicons
              name={ended ? 'refresh' : 'play'}
              size={34}
              color={colors.text}
              style={ended ? undefined : styles.playGlyph}
            />
          </View>
        </View>
      )}

      {children}

      {onToggleMute && (
        <View style={[styles.muteWrap, { top: muteTop }, styles.boxNone]}>
          {emphasizeUnmute && muted ? (
            <Pressable
              onPress={onToggleMute}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Activer le son"
              style={({ pressed }) => [styles.unmutePill, pressed && styles.pressed]}
            >
              <Ionicons name="volume-mute" size={18} color={colors.onAccent} />
              <Text style={styles.unmuteText}>Activer le son</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={onToggleMute}
              accessibilityRole="button"
              accessibilityLabel={muted ? 'Activer le son' : 'Couper le son'}
              style={styles.muteHit}
            >
              {({ pressed }) => (
                <View style={[styles.muteCircle, pressed && styles.pressed]}>
                  <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={20} color={colors.text} />
                </View>
              )}
            </Pressable>
          )}
        </View>
      )}

      {progress != null && <ProgressBar progress={progress} />}
    </View>
  );
}

export function ProgressBar({ progress }: { progress: number }) {
  const pct = clamp01(progress) * 100;
  return (
    <View
      style={[styles.progressTrack, styles.none]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
    >
      <View style={[styles.progressFill, { width: `${pct}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  boxNone: { pointerEvents: 'box-none' },
  none: { pointerEvents: 'none' },
  center: { alignItems: 'center', justifyContent: 'center' },
  playBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playGlyph: { marginLeft: 4 },
  muteWrap: {
    position: 'absolute',
    right: space.md,
    alignItems: 'flex-end',
  },
  muteHit: {
    width: HIT,
    height: HIT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  muteCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  unmutePill: {
    minHeight: HIT - 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
    paddingHorizontal: space.md + 2,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  unmuteText: { ...type.caption, fontWeight: '700', color: colors.onAccent },
  pressed: { opacity: 0.7 },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: PROGRESS_HEIGHT,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.text,
  },
});
