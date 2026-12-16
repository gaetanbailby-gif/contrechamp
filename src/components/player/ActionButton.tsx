import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, HIT, radius, space, type } from '@/theme/tokens';

type IconName = ComponentProps<typeof Ionicons>['name'];

export interface ActionButtonProps {
  label: string;
  onPress(): void;
  icon?: IconName;
  variant?: 'primary' | 'secondary';
  accessibilityHint?: string;
}

/** Bouton pilule sobre utilisé par les cartes du lecteur (Lire ici, Ouvrir…). */
export function ActionButton({ label, onPress, icon, variant = 'primary', accessibilityHint }: ActionButtonProps) {
  const primary = variant === 'primary';
  const fg = primary ? colors.onAccent : colors.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [
        styles.base,
        primary ? styles.primary : styles.secondary,
        pressed && styles.pressed,
      ]}
    >
      {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
      <Text style={[styles.label, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: HIT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingHorizontal: space.xl,
    borderRadius: radius.pill,
  },
  primary: { backgroundColor: colors.accent },
  secondary: {
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  pressed: { opacity: 0.7 },
  label: { ...type.bodyStrong },
});
