import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius, space, type } from '@/theme/tokens';

import type { IconName } from './types';

export interface BadgeProps {
  label: string;
  /** 'signal' (ambre) est réservé aux avertissements : démo, extrait non vérifié. */
  variant?: 'neutral' | 'signal';
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}

/** Petite étiquette non interactive. */
export function Badge({ label, variant = 'neutral', icon, style }: BadgeProps) {
  const signal = variant === 'signal';
  const fg = signal ? colors.onSignal : colors.text;
  return (
    <View style={[styles.base, signal ? styles.signal : styles.neutral, style]} accessibilityRole="text" accessibilityLabel={label}>
      {icon ? <Ionicons name={icon} size={12} color={fg} /> : null}
      <Text style={[styles.label, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  neutral: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  signal: { backgroundColor: colors.signal },
  label: { ...type.micro, letterSpacing: 0.2 },
});
