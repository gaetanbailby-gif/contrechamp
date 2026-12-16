import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, space, type } from '@/theme/tokens';

import { Button } from './Button';
import type { IconName } from './types';

export interface EmptyStateProps {
  title: string;
  message?: string;
  icon?: IconName;
  actionLabel?: string;
  onAction?(): void;
  secondaryActionLabel?: string;
  onSecondaryAction?(): void;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** État vide / erreur centré : icône, titre, message, actions. */
export function EmptyState({
  title,
  message,
  icon = 'albums-outline',
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  children,
  style,
}: EmptyStateProps) {
  return (
    <View style={[styles.root, style]}>
      <View style={styles.iconWrap}>
        <Ionicons name={icon} size={28} color={colors.textDim} />
      </View>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      {children}
      {(actionLabel && onAction) || (secondaryActionLabel && onSecondaryAction) ? (
        <View style={styles.actions}>
          {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} style={styles.action} /> : null}
          {secondaryActionLabel && onSecondaryAction ? (
            <Button label={secondaryActionLabel} onPress={onSecondaryAction} variant="ghost" style={styles.action} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center', padding: space.xxl, gap: space.sm },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.sm,
  },
  title: { ...type.headline, color: colors.text, textAlign: 'center' },
  message: { ...type.callout, color: colors.textDim, textAlign: 'center', maxWidth: 340 },
  actions: { marginTop: space.lg, alignItems: 'center', gap: space.xs },
  action: { alignSelf: 'center' },
});
