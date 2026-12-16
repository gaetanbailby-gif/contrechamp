import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, HIT, space, type } from '@/theme/tokens';

export interface SectionTitleProps {
  children: string;
  /** Lien d'action à droite (ex. « Tout voir »). */
  action?: { label: string; onPress(): void };
  style?: StyleProp<ViewStyle>;
}

/** Titre de section discret (petites capitales espacées). */
export function SectionTitle({ children, action, style }: SectionTitleProps) {
  return (
    <View style={[styles.row, style]}>
      <Text style={styles.text} accessibilityRole="header">
        {children.toUpperCase()}
      </Text>
      {action ? (
        <Pressable
          onPress={action.onPress}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <Text style={styles.actionText}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space.xl,
    marginBottom: space.sm,
  },
  text: { ...type.micro, color: colors.textFaint, letterSpacing: 1.1 },
  action: { minHeight: HIT / 2, justifyContent: 'center' },
  actionText: { ...type.caption, color: colors.text, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
