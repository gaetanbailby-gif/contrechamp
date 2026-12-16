import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius, space } from '@/theme/tokens';

export interface CardProps {
  children: ReactNode;
  onPress?(): void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** Retire le padding interne (listes de SettingRow avec leurs propres marges). */
  flush?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Surface groupant du contenu (fond légèrement relevé, coins arrondis). */
export function Card({ children, onPress, accessibilityLabel, accessibilityHint, flush = false, style }: CardProps) {
  if (!onPress) return <View style={[styles.card, flush && styles.flush, style]}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [styles.card, flush && styles.flush, pressed && styles.pressed, style]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: space.lg,
  },
  flush: { paddingVertical: 0 },
  pressed: { backgroundColor: colors.surfaceRaised },
});
