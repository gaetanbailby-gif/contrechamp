import Ionicons from '@expo/vector-icons/Ionicons';
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, HIT, space, type } from '@/theme/tokens';

import type { IconName } from './types';

export interface IconButtonProps {
  icon: IconName;
  onPress(): void;
  /** Obligatoire : l'icône seule n'est pas lisible par un lecteur d'écran. */
  accessibilityLabel: string;
  accessibilityHint?: string;
  onLongPress?(): void;
  /** Taille de l'icône (défaut 22). La zone tactile fait toujours ≥ 44 pt. */
  size?: number;
  /**
   * 'plain' : icône seule ; 'surface' : rond gris ; 'overlay' : rond translucide
   * (sur une vidéo) ; 'solid' : rond blanc plein.
   */
  variant?: 'plain' | 'surface' | 'overlay' | 'solid';
  selected?: boolean;
  disabled?: boolean;
  /** Petit libellé sous l'icône (colonne d'actions du fil). */
  label?: string;
  color?: string;
  style?: StyleProp<ViewStyle>;
}

export function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  onLongPress,
  size = 22,
  variant = 'plain',
  selected,
  disabled = false,
  label,
  color,
  style,
}: IconButtonProps) {
  const fg = color ?? (variant === 'solid' ? colors.onAccent : colors.text);
  const circle = variant === 'plain' ? null : styles[variant];
  const diameter = Math.max(36, size + 16);

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, selected }}
      // react-native-web ignore accessibilityState : bouton bascule → aria-pressed.
      {...(Platform.OS === 'web' && selected !== undefined ? ({ 'aria-pressed': selected } as object) : null)}
      style={[styles.hit, disabled && styles.disabled, style]}
    >
      {({ pressed }) => (
        <>
          <View
            style={[
              styles.center,
              circle && [circle, { width: diameter, height: diameter, borderRadius: diameter / 2 }],
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name={icon} size={size} color={fg} />
          </View>
          {label ? (
            <Text style={styles.label} numberOfLines={1}>
              {label}
            </Text>
          ) : null}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hit: { minWidth: HIT, minHeight: HIT, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  surface: { backgroundColor: colors.surfaceRaised, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  overlay: { backgroundColor: 'rgba(0,0,0,0.4)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.2)' },
  solid: { backgroundColor: colors.accent },
  pressed: { opacity: 0.6, transform: [{ scale: 0.94 }] },
  disabled: { opacity: 0.4 },
  label: { ...type.micro, color: colors.text, marginTop: space.xxs, textAlign: 'center' },
});
