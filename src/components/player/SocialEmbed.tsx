import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useEffectEvent, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { aspectValue, embedUrl, platformLabel, resolveAspect } from '@/lib/platforms';
import { colors, HIT, radius, space, type } from '@/theme/tokens';
import type { Clip } from '@/types/content';

import { ActionButton } from './ActionButton';
import { EmbedFrame } from './EmbedFrame';
import { openInApp } from './external';
import { PlayerPoster } from './PlayerPoster';

export interface SocialEmbedProps {
  clip: Clip;
  width: number;
  height: number;
  /** Écran masqué / app en arrière-plan / navigateur ouvert : le cadre intégré est fermé (son coupé). */
  suspended?: boolean;
  onInteractiveChange?(interactive: boolean): void;
}

const FRAME_MAX_HEIGHT_RATIO = 0.75;
const SIDE_MARGIN = 24;

function frameSize(clip: Clip, width: number, height: number) {
  const maxH = Math.round(height * FRAME_MAX_HEIGHT_RATIO);
  const maxW = Math.max(200, width - SIDE_MARGIN * 2);
  if (clip.platform === 'instagram') {
    // La page d'intégration Instagram ajoute en-tête et légende : on garde
    // une largeur « carte » et toute la hauteur autorisée (défilement interne).
    return { width: Math.min(maxW, 380), height: maxH };
  }
  const a = aspectValue(resolveAspect(clip) ?? '16:9');
  let w = maxW;
  let h = w / a;
  if (h > maxH) {
    h = maxH;
    w = h * a;
  }
  return { width: Math.round(w), height: Math.round(h) };
}

/**
 * Instagram / Facebook : pas d'API de contrôle de lecture. Poster + « Lire
 * ici » (mode interactif dans un cadre central, ≤ 75 % de la hauteur, gestes
 * actifs dans le cadre uniquement, marges libres pour swiper) + « Ouvrir
 * dans Instagram / Facebook ».
 */
export function SocialEmbed({ clip, width, height, suspended = false, onInteractiveChange }: SocialEmbedProps) {
  const [interactive, setInteractive] = useState(false);
  // Pas d'API de pause : quitter le mode interactif démonte la WebView et arrête le son.
  if (suspended && interactive) setInteractive(false);
  const label = platformLabel(clip.platform);
  const uri = embedUrl(clip, { autoplay: true, muted: false });
  const aspect = resolveAspect(clip);

  const notifyInteractive = useEffectEvent((value: boolean) => onInteractiveChange?.(value));
  useEffect(() => {
    if (!interactive) return;
    notifyInteractive(true);
    return () => notifyInteractive(false);
  }, [interactive]);

  const frame = frameSize(clip, width, height);
  const frameUri =
    uri && clip.platform === 'facebook' ? `${uri}&width=${frame.width}&height=${frame.height}` : uri;

  return (
    <View style={[styles.root, { width, height }]}>
      <PlayerPoster clip={clip} width={width} height={height} aspect={aspect} compact={!interactive} />

      {!interactive ? (
        <View style={[StyleSheet.absoluteFill, styles.center, styles.boxNone]}>
          <View style={[styles.actions, styles.boxNone]}>
            {frameUri ? (
              <ActionButton
                label="Lire ici"
                icon="play"
                onPress={() => setInteractive(true)}
                accessibilityHint={`Affiche la vidéo ${label} dans un cadre au centre de l’écran`}
              />
            ) : null}
            <ActionButton
              label={`Ouvrir dans ${label}`}
              icon="open-outline"
              variant="secondary"
              onPress={() => void openInApp(clip.url)}
            />
            <Text style={styles.note}>
              {label} ne permet pas le contrôle de la lecture depuis l’application.
            </Text>
          </View>
        </View>
      ) : (
        <>
          {/* Voile : ne capte aucun geste, les marges restent libres pour swiper. */}
          <View style={[StyleSheet.absoluteFill, styles.dim]} />
          <View style={[StyleSheet.absoluteFill, styles.center, styles.boxNone]}>
            <View style={{ width: frame.width }}>
              <View style={styles.frameHeader}>
                <Pressable
                  onPress={() => void openInApp(clip.url)}
                  accessibilityRole="link"
                  accessibilityLabel={`Ouvrir dans ${label}`}
                  style={styles.headerHit}
                >
                  <Ionicons name="open-outline" size={20} color={colors.text} />
                </Pressable>
                <Pressable
                  onPress={() => setInteractive(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Fermer la vidéo"
                  style={styles.headerHit}
                >
                  <View style={styles.closeCircle}>
                    <Ionicons name="close" size={22} color={colors.text} />
                  </View>
                </Pressable>
              </View>
              <View style={[styles.frame, { width: frame.width, height: frame.height }]}>
                {frameUri ? (
                  <EmbedFrame uri={frameUri} width={frame.width} height={frame.height} title={`Vidéo ${label}`} />
                ) : null}
              </View>
            </View>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { overflow: 'hidden', backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  boxNone: { pointerEvents: 'box-none' },
  actions: {
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.xl,
    marginBottom: '20%',
  },
  note: { ...type.caption, color: colors.textFaint, textAlign: 'center', maxWidth: 280, marginTop: space.xs },
  dim: { backgroundColor: 'rgba(0,0,0,0.72)', pointerEvents: 'none' },
  frameHeader: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: space.xs,
    marginRight: -space.sm,
  },
  headerHit: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' },
  closeCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frame: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
});
