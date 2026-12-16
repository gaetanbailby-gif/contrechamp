import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { platformLabel, resolveAspect, thumbnailUrl } from '@/lib/platforms';
import { colors, space, type } from '@/theme/tokens';
import type { AspectRatio, Clip, Platform } from '@/types/content';

import { mediaBox, needsBackdrop } from './layout';

type IconName = ComponentProps<typeof Ionicons>['name'];

export const PLATFORM_ICONS: Record<Platform, IconName> = {
  youtube: 'logo-youtube',
  tiktok: 'logo-tiktok',
  instagram: 'logo-instagram',
  facebook: 'logo-facebook',
  video: 'videocam',
  text: 'document-text-outline',
};

export interface PlayerPosterProps {
  clip: Clip;
  width: number;
  height: number;
  aspect?: AspectRatio;
  /** Masque le libellé de plateforme de la carte neutre (si un contenu est affiché par-dessus). */
  compact?: boolean;
  children?: ReactNode;
}

/**
 * Poster d'un extrait (aucun lecteur monté) :
 *  - miniature nette dans le cadre du média, sur fond flouté et assombri de
 *    la même miniature quand le média ne remplit pas le slide ;
 *  - sans miniature : carte neutre sombre avec le nom de la plateforme.
 */
export function PlayerPoster({ clip, width, height, aspect, compact = false, children }: PlayerPosterProps) {
  const thumb = thumbnailUrl(clip);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const showThumb = thumb != null && failedUri !== thumb;
  const resolved = aspect ?? resolveAspect(clip);
  const box = mediaBox(resolved, width, height);

  return (
    <View style={[styles.root, { width, height }]}>
      {showThumb ? (
        <>
          {needsBackdrop(box, width, height) && (
            <>
              <Image
                source={{ uri: thumb }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                blurRadius={40}
                transition={0}
                accessible={false}
              />
              <View style={[StyleSheet.absoluteFill, styles.backdropDim]} />
            </>
          )}
          <Image
            source={{ uri: thumb }}
            style={{ position: 'absolute', left: box.left, top: box.top, width: box.width, height: box.height }}
            contentFit="cover"
            transition={150}
            onError={() => setFailedUri(thumb)}
            accessible={false}
          />
        </>
      ) : (
        <NeutralCard platform={clip.platform} sourceName={compact ? undefined : clip.sourceName} />
      )}
      {children}
    </View>
  );
}

function NeutralCard({ platform, sourceName }: { platform: Platform; sourceName?: string }) {
  return (
    <View style={[StyleSheet.absoluteFill, styles.neutral]}>
      <View style={styles.neutralInner}>
        <Ionicons name={PLATFORM_ICONS[platform]} size={40} color={colors.textFaint} />
        <Text style={styles.neutralLabel}>{platformLabel(platform)}</Text>
        {sourceName ? (
          <Text style={styles.neutralSource} numberOfLines={1}>
            {sourceName}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { overflow: 'hidden', backgroundColor: colors.bg },
  backdropDim: { backgroundColor: 'rgba(0,0,0,0.55)' },
  neutral: {
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  neutralInner: {
    alignItems: 'center',
    gap: space.sm,
    // Légèrement au-dessus du centre : le bas est occupé par l'overlay.
    marginBottom: '20%',
  },
  neutralLabel: { ...type.headline, color: colors.textDim },
  neutralSource: { ...type.caption, color: colors.textFaint, maxWidth: 260 },
});
