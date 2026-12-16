import { StyleSheet, Text, View } from 'react-native';

import { platformLabel } from '@/lib/platforms';
import { colors, radius, space, type } from '@/theme/tokens';
import type { Clip } from '@/types/content';

import { ActionButton } from './ActionButton';
import { openInApp, openInBrowser } from './external';

export interface EmbedFallbackProps {
  clip: Clip;
  title?: string;
  message?: string;
}

function openLabel(clip: Clip): string {
  switch (clip.platform) {
    case 'youtube':
      return 'Ouvrir sur YouTube';
    case 'tiktok':
    case 'instagram':
    case 'facebook':
      return `Ouvrir dans ${platformLabel(clip.platform)}`;
    default:
      return 'Ouvrir la source';
  }
}

/**
 * Carte de repli quand la lecture intégrée échoue (intégration interdite,
 * vidéo supprimée, réseau…) : message sobre + lien vers l'original.
 * À poser au-dessus d'un PlayerPoster.
 */
export function EmbedFallback({
  clip,
  title = 'Lecture intégrée impossible',
  message = 'La source ne permet pas de lire cet extrait dans l’application.',
}: EmbedFallbackProps) {
  const open = () => {
    if (clip.platform === 'youtube' || clip.platform === 'video') void openInBrowser(clip.url);
    else void openInApp(clip.url);
  };
  return (
    <View style={[StyleSheet.absoluteFill, styles.wrap]}>
      <View style={styles.card}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.message}>{message}</Text>
        <ActionButton label={openLabel(clip)} icon="open-outline" onPress={open} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xl,
    backgroundColor: 'rgba(0,0,0,0.55)',
    pointerEvents: 'box-none',
  },
  card: {
    maxWidth: 340,
    alignItems: 'center',
    gap: space.md,
    padding: space.xl,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    marginBottom: '15%',
  },
  title: { ...type.headline, color: colors.text, textAlign: 'center' },
  message: { ...type.callout, color: colors.textDim, textAlign: 'center' },
});
