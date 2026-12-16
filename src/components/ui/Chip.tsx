import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, HIT, radius, space, type } from '@/theme/tokens';

import type { IconName } from './types';

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?(): void;
  icon?: IconName;
  /** 'surface' (défaut, sur fond d'écran) ou 'overlay' (translucide, sur une vidéo). */
  variant?: 'surface' | 'overlay';
  size?: 'sm' | 'md';
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Pastille (filtre, thème, action secondaire). Sélectionnée = pleine (blanc),
 * sinon contour. Si `onPress`, la zone tactile atteint 44 pt (hitSlop).
 */
export function Chip({
  label,
  selected = false,
  onPress,
  icon,
  variant = 'surface',
  size = 'md',
  accessibilityLabel,
  accessibilityHint,
  style,
}: ChipProps) {
  const height = size === 'sm' ? 26 : 34;
  const fg = selected ? colors.onAccent : colors.text;
  const body = (pressed: boolean) => (
    <View
      style={[
        styles.base,
        { height, paddingHorizontal: size === 'sm' ? space.sm + 2 : space.md },
        variant === 'overlay' ? styles.overlay : styles.surface,
        selected && styles.selected,
        pressed && styles.pressed,
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={size === 'sm' ? 12 : 15} color={fg} /> : null}
      <Text style={[size === 'sm' ? styles.labelSm : styles.label, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );

  if (!onPress) return body(false);

  const slop = Math.max(0, Math.ceil((HIT - height) / 2));
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: slop, bottom: slop, left: 4, right: 4 }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected }}
      style={styles.pressable}
    >
      {({ pressed }) => body(pressed)}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: { alignSelf: 'flex-start' },
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: space.xs + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  surface: { backgroundColor: colors.surface, borderColor: colors.border },
  overlay: { backgroundColor: 'rgba(0,0,0,0.38)', borderColor: 'rgba(255,255,255,0.22)' },
  selected: { backgroundColor: colors.accent, borderColor: colors.accent },
  pressed: { opacity: 0.7 },
  label: { ...type.caption, fontWeight: '600' },
  labelSm: { ...type.micro, fontSize: 12 },
});
