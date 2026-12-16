import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { initials } from '@/lib/format';
import { colors } from '@/theme/tokens';

export interface AvatarProps {
  name: string;
  /** Diamètre en points (défaut 40). */
  size?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Avatar neutre : initiales sur fond gris identique pour TOUS les candidats
 * (aucune photo, aucune couleur de parti — ARCHITECTURE §1.1-6).
 * Décoratif pour les lecteurs d'écran : le nom est toujours affiché à côté.
 */
export function Avatar({ name, size = 40, style }: AvatarProps) {
  const label = initials(name);
  const fontSize = Math.round(size * (label.length > 1 ? 0.36 : 0.42));
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2 }, style]}
    >
      <Text style={[styles.text, { fontSize, lineHeight: Math.round(fontSize * 1.2) }]} allowFontScaling={false}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    backgroundColor: colors.avatarBg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  text: { color: colors.avatarText, fontWeight: '700', letterSpacing: 0.5 },
});
