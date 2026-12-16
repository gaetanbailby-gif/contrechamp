import { StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/ui';
import { colors, space } from '@/theme/tokens';
import type { RatingValue } from '@/types/content';

import { RAIL_WIDTH } from './layout';

export interface ActionRailProps {
  rating: RatingValue | undefined;
  onRate(value: RatingValue): void;
  onDetails(): void;
  onOpen(): void;
  /** Absent → pas de bouton Son (extrait sans piste audio contrôlable). */
  onToggleMute?(): void;
  muted: boolean;
}

/**
 * Colonne d'actions à droite du slide. D'accord / Pas d'accord : re-toucher
 * efface ; appui long sur l'un ou l'autre = « Mitigé » (état visible).
 * Les avis restent sur l'appareil et n'influencent jamais le fil.
 */
export function ActionRail({ rating, onRate, onDetails, onOpen, onToggleMute, muted }: ActionRailProps) {
  const agree = rating === 'agree';
  const disagree = rating === 'disagree';
  const neutral = rating === 'neutral';
  const hint = 'Re-toucher pour effacer. Appui long : mitigé.';

  return (
    <View style={styles.rail}>
      <IconButton
        icon={agree ? 'thumbs-up' : 'thumbs-up-outline'}
        variant={agree ? 'solid' : 'overlay'}
        selected={agree}
        label="D’accord"
        accessibilityLabel="D’accord"
        accessibilityHint={hint}
        onPress={() => onRate('agree')}
        onLongPress={() => onRate('neutral')}
      />
      {neutral ? (
        <IconButton
          icon="remove"
          variant="solid"
          selected
          label="Mitigé"
          accessibilityLabel="Mitigé"
          accessibilityHint="Toucher pour effacer l’avis."
          onPress={() => onRate('neutral')}
        />
      ) : null}
      <IconButton
        icon={disagree ? 'thumbs-down' : 'thumbs-down-outline'}
        variant={disagree ? 'solid' : 'overlay'}
        selected={disagree}
        label="Pas d’accord"
        accessibilityLabel="Pas d’accord"
        accessibilityHint={hint}
        onPress={() => onRate('disagree')}
        onLongPress={() => onRate('neutral')}
      />
      <View style={styles.sep} />
      <IconButton
        icon="information-circle-outline"
        variant="overlay"
        label="Détails"
        accessibilityLabel="Détails de l’extrait"
        onPress={onDetails}
      />
      {onToggleMute ? (
        <IconButton
          icon={muted ? 'volume-mute-outline' : 'volume-high-outline'}
          variant="overlay"
          label="Son"
          accessibilityLabel={muted ? 'Activer le son' : 'Couper le son'}
          onPress={onToggleMute}
        />
      ) : null}
      <IconButton
        icon="open-outline"
        variant="overlay"
        label="Ouvrir"
        accessibilityLabel="Ouvrir la source originale"
        onPress={onOpen}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { width: RAIL_WIDTH, alignItems: 'center', gap: space.sm },
  sep: { width: 18, height: StyleSheet.hairlineWidth, backgroundColor: colors.borderStrong, marginVertical: space.xxs },
});
