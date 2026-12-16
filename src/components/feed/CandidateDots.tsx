import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, space, type } from '@/theme/tokens';

/** Hauteur visuelle de l'indicateur (zone tactile étendue à 44 pt par hitSlop). */
const ROW_HEIGHT = 26;

export interface CandidateDotsProps {
  /** Noms des candidats, dans l'ordre des slides. */
  names: readonly string[];
  index: number;
  onSelect(index: number): void;
}

/**
 * Indicateur de position parmi les candidats d'une question : « 2/7 » + un
 * point par candidat. Toucher un point affiche ce candidat.
 */
export function CandidateDots({ names, index, onSelect }: CandidateDotsProps) {
  const count = names.length;
  const hit = count <= 6 ? 24 : count <= 9 ? 20 : 15;

  return (
    <View style={styles.row}>
      <Text style={styles.counter} accessibilityLabel={`Candidat ${index + 1} sur ${count}`}>
        {index + 1}/{count}
      </Text>
      {count > 1 ? (
        <View style={styles.dots} accessibilityRole="tablist">
          {names.map((name, i) => {
            const selected = i === index;
            return (
              <Pressable
                key={`${i}-${name}`}
                onPress={() => onSelect(i)}
                hitSlop={{ top: 9, bottom: 9 }}
                accessibilityRole="tab"
                accessibilityLabel={`Voir ${name}`}
                accessibilityState={{ selected }}
                style={[styles.hit, { width: hit }]}
              >
                <View style={[styles.dot, selected && styles.dotSelected]} />
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    height: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingLeft: space.sm + 2,
    paddingRight: space.xs,
    borderRadius: ROW_HEIGHT / 2,
    backgroundColor: 'rgba(0,0,0,0.38)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  counter: { ...type.micro, fontSize: 12, color: colors.text, fontVariant: ['tabular-nums'] },
  dots: { flexDirection: 'row', alignItems: 'center' },
  hit: { height: ROW_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.38)' },
  dotSelected: { width: 14, backgroundColor: colors.text },
});
