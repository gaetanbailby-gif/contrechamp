import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, HIT, radius, space, type } from '@/theme/tokens';

import type { IconName } from './types';

export interface ButtonProps {
  label: string;
  onPress(): void;
  /** 'primary' : plein blanc ; 'secondary' : contour ; 'ghost' : texte seul. */
  variant?: 'primary' | 'secondary' | 'ghost';
  icon?: IconName;
  iconPosition?: 'left' | 'right';
  size?: 'md' | 'sm';
  disabled?: boolean;
  loading?: boolean;
  /** Prend toute la largeur disponible. */
  fullWidth?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  iconPosition = 'left',
  size = 'md',
  disabled = false,
  loading = false,
  fullWidth = false,
  accessibilityLabel,
  accessibilityHint,
  style,
}: ButtonProps) {
  const fg = variant === 'primary' ? colors.onAccent : colors.text;
  const inactive = disabled || loading;
  const iconEl = icon ? <Ionicons name={icon} size={size === 'sm' ? 16 : 18} color={fg} /> : null;

  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      hitSlop={size === 'sm' ? 6 : 0}
      style={[fullWidth ? styles.full : styles.auto, style]}
    >
      {({ pressed }) => (
        <View
          style={[
            styles.base,
            size === 'sm' ? styles.sm : styles.md,
            styles[variant],
            pressed && styles.pressed,
            inactive && styles.disabled,
          ]}
        >
          {loading ? (
            <ActivityIndicator size="small" color={fg} />
          ) : (
            <>
              {iconPosition === 'left' ? iconEl : null}
              <Text style={[size === 'sm' ? styles.labelSm : styles.label, { color: fg }]} numberOfLines={1}>
                {label}
              </Text>
              {iconPosition === 'right' ? iconEl : null}
            </>
          )}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  auto: { alignSelf: 'flex-start' },
  full: { alignSelf: 'stretch' },
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    borderRadius: radius.pill,
  },
  md: { minHeight: HIT + 4, paddingHorizontal: space.xl },
  sm: { minHeight: 36, paddingHorizontal: space.lg },
  primary: { backgroundColor: colors.accent },
  secondary: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.borderStrong },
  ghost: { backgroundColor: 'transparent', paddingHorizontal: space.md },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
  label: { ...type.bodyStrong },
  labelSm: { ...type.callout, fontWeight: '600' },
});
