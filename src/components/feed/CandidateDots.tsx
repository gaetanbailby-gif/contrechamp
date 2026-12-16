import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type AccessibilityActionEvent } from 'react-native';

import { Avatar, Sheet } from '@/components/ui';
import { colors, HIT, space, type } from '@/theme/tokens';

/** Hauteur visuelle de l'indicateur (zone tactile étendue à 44 pt par hitSlop). */
const ROW_HEIGHT = 26;
/** Au-delà, un point par candidat n'est plus lisible ni touchable. */
const MAX_DOTS = 9;
/** Largeur approximative du compteur « 10/12 » + marges de la pastille. */
const CHROME_WIDTH = 56;
const TRACK_WIDTH = 64;

export interface CandidateDotsProps {
  /** Libellés des pages, dans l'ordre (noms des candidats, puis éventuellement la carte récapitulative). */
  names: readonly string[];
  index: number;
  onSelect(index: number): void;
  /** La dernière page est la carte « sans intervention trouvée » (listée à part, en dernier). */
  lastIsSummary?: boolean;
  /** Largeur disponible pour l'indicateur (mesurée) ; absente → décision sur le seul nombre. */
  availableWidth?: number;
}

function dotHit(count: number): number {
  return count <= 6 ? 24 : 20;
}

/**
 * Indicateur de position parmi les pages d'une question : toujours « n/N ».
 *  - peu de pages (≤ 9, et la place le permet) : un point touchable par page ;
 *  - sinon (jusqu'à 30+ candidats) : compteur + barre de progression compacte
 *    (non touchable) et un bouton « Tous les candidats » ouvrant la liste
 *    alphabétique (lignes de 44 pt). Le compteur est réglable au lecteur
 *    d'écran (balayer haut / bas = page suivante / précédente).
 */
export function CandidateDots({ names, index, onSelect, lastIsSummary = false, availableWidth }: CandidateDotsProps) {
  const [listOpen, setListOpen] = useState(false);
  const count = names.length;
  const hit = dotHit(count);
  const dotsWidth = count * hit + CHROME_WIDTH;
  const compact = count > MAX_DOTS || (availableWidth != null && availableWidth > 0 && dotsWidth > availableWidth);
  const current = names[index] ?? '';
  const valueText = `${current}, ${index + 1} sur ${count}`;

  if (!compact) {
    return (
      <View style={styles.row}>
        <Text style={styles.counter} accessibilityLabel={`Page ${index + 1} sur ${count}`}>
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

  const onAction = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === 'increment' && index < count - 1) onSelect(index + 1);
    if (e.nativeEvent.actionName === 'decrement' && index > 0) onSelect(index - 1);
  };

  // Liste : candidats par ordre alphabétique (aucun ordre implicite), la carte récapitulative en dernier.
  const entries = names.map((name, i) => ({ name, i }));
  const summary = lastIsSummary ? entries.pop() : undefined;
  entries.sort((a, b) => a.name.localeCompare(b.name, 'fr') || a.i - b.i);
  if (summary) entries.push(summary);

  return (
    <View style={styles.row}>
      <View
        style={styles.compact}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Position dans la question"
        accessibilityValue={{ text: valueText }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={onAction}
      >
        <Text style={styles.counter}>
          {index + 1}/{count}
        </Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${((index + 1) / count) * 100}%` }]} />
        </View>
      </View>
      <Pressable
        onPress={() => setListOpen(true)}
        hitSlop={{ top: 9, bottom: 9, left: 6, right: 6 }}
        accessibilityRole="button"
        accessibilityLabel="Tous les candidats"
        accessibilityHint="Ouvre la liste des candidats de cette question, par ordre alphabétique"
        style={styles.listBtn}
      >
        <Ionicons name="list" size={16} color={colors.text} />
      </Pressable>
      {listOpen ? (
        <Sheet visible={listOpen} onClose={() => setListOpen(false)} title="Candidats de cette question">
          {entries.map(({ name, i }) => {
            const selected = i === index;
            const isSummary = summary !== undefined && i === summary.i;
            return (
              <Pressable
                key={`${i}-${name}`}
                onPress={() => {
                  setListOpen(false);
                  onSelect(i);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Voir ${name}`}
                accessibilityState={{ selected }}
                style={({ pressed }) => [styles.listRow, pressed && styles.pressed]}
              >
                {isSummary ? (
                  <View style={styles.summaryIcon}>
                    <Ionicons name="ellipsis-horizontal" size={16} color={colors.textDim} />
                  </View>
                ) : (
                  <Avatar name={name} size={28} />
                )}
                <Text style={[styles.listName, isSummary && styles.listSummary]} numberOfLines={1}>
                  {name}
                </Text>
                {selected ? <Ionicons name="checkmark" size={18} color={colors.text} /> : null}
              </Pressable>
            );
          })}
        </Sheet>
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
  compact: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: ROW_HEIGHT },
  track: {
    width: TRACK_WIDTH,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.25)',
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: 2, backgroundColor: colors.text },
  listBtn: { height: ROW_HEIGHT, width: 28, alignItems: 'center', justifyContent: 'center' },
  listRow: {
    minHeight: HIT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.xs,
  },
  pressed: { opacity: 0.6 },
  summaryIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listName: { ...type.body, color: colors.text, flex: 1 },
  listSummary: { color: colors.textDim },
});
