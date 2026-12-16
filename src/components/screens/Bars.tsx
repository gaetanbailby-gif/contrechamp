import { StyleSheet, Text, View } from 'react-native';

import { colors, radius, space, type } from '@/theme/tokens';

function pct(part: number, total: number): `${number}%` {
  if (!(total > 0) || !(part > 0)) return '0%';
  return `${Math.min(100, (part / total) * 100)}%`;
}

export interface DivergingBarProps {
  agree: number;
  neutral: number;
  disagree: number;
  accessibilityLabel?: string;
}

/**
 * Barre divergente : « pas d'accord » à gauche du centre, « d'accord » à
 * droite, « mitigé » réparti de part et d'autre du centre.
 */
export function DivergingBar({ agree, neutral, disagree, accessibilityLabel }: DivergingBarProps) {
  const total = agree + neutral + disagree;
  return (
    <View style={styles.track} accessible accessibilityLabel={accessibilityLabel}>
      <View style={[styles.half, styles.left]}>
        <View style={[styles.neutral, { width: pct(neutral / 2, total) }]} />
        <View style={[styles.disagree, { width: pct(disagree, total) }]} />
      </View>
      <View style={styles.center} />
      <View style={styles.half}>
        <View style={[styles.neutral, { width: pct(neutral / 2, total) }]} />
        <View style={[styles.agree, { width: pct(agree, total) }]} />
      </View>
    </View>
  );
}

/** Légende de la barre divergente. */
export function DivergingLegend() {
  return (
    <View style={styles.legend}>
      <LegendItem style={styles.disagree} label="Pas d’accord" />
      <LegendItem style={styles.neutral} label="Mitigé" />
      <LegendItem style={styles.agree} label="D’accord" />
    </View>
  );
}

function LegendItem({ style, label }: { style: object; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.swatch, style]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

/** Petite jauge horizontale (0..max). */
export function MeterBar({ value, max, accessibilityLabel }: { value: number; max: number; accessibilityLabel?: string }) {
  return (
    <View style={styles.meter} accessible={!!accessibilityLabel} accessibilityLabel={accessibilityLabel}>
      <View style={[styles.meterFill, { width: pct(value, max) }]} />
    </View>
  );
}

const BAR_H = 10;

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    height: BAR_H,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
  },
  half: { flex: 1, flexDirection: 'row', height: BAR_H },
  left: { flexDirection: 'row-reverse' },
  center: { width: 2, height: BAR_H, backgroundColor: colors.bg },
  agree: { height: BAR_H, backgroundColor: colors.text },
  disagree: { height: BAR_H, backgroundColor: colors.textFaint },
  neutral: { height: BAR_H, backgroundColor: colors.borderStrong },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  swatch: { width: 12, height: 8, borderRadius: 2 },
  legendText: { ...type.caption, color: colors.textDim },
  meter: { height: 4, borderRadius: radius.pill, backgroundColor: colors.surfaceRaised, overflow: 'hidden' },
  meterFill: { height: 4, backgroundColor: colors.textDim },
});
