import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors } from '@/theme/tokens';

export interface DividerProps {
  /** Retrait à gauche (ex. pour s'aligner sur le texte d'une ligne avec icône). */
  inset?: number;
  /** Marge verticale (défaut 0). */
  spacing?: number;
  style?: StyleProp<ViewStyle>;
}

export function Divider({ inset = 0, spacing = 0, style }: DividerProps) {
  return <View style={[styles.line, { marginLeft: inset, marginVertical: spacing }, style]} accessible={false} />;
}

const styles = StyleSheet.create({
  line: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, alignSelf: 'stretch' },
});
