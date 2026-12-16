import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, HIT, space, type } from '@/theme/tokens';

import type { IconName } from './types';

export interface SettingRowProps {
  label: string;
  description?: string;
  /** Élément à droite (Toggle, valeur, bouton…). */
  right?: ReactNode;
  icon?: IconName;
  /** Rend toute la ligne pressable (affiche un chevron si `right` est absent). */
  onPress?(): void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Ligne de réglage : libellé, description facultative, élément à droite. */
export function SettingRow({
  label,
  description,
  right,
  icon,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  disabled = false,
  style,
}: SettingRowProps) {
  const content = (pressed: boolean) => (
    <View style={[styles.row, pressed && styles.pressed, disabled && styles.disabled, style]}>
      {icon ? (
        <View style={styles.icon}>
          <Ionicons name={icon} size={20} color={colors.textDim} />
        </View>
      ) : null}
      <View style={styles.texts}>
        <Text style={styles.label}>{label}</Text>
        {description ? <Text style={styles.description}>{description}</Text> : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={colors.textFaint} /> : null)}
    </View>
  );

  if (!onPress) return content(false);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint ?? description}
      accessibilityState={{ disabled }}
    >
      {({ pressed }) => content(pressed)}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: HIT + 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
  },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.4 },
  icon: { width: 28, alignItems: 'center' },
  texts: { flex: 1, gap: space.xxs },
  label: { ...type.body, color: colors.text },
  description: { ...type.callout, color: colors.textDim },
});
