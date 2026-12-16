import { StyleSheet, Text, View } from 'react-native';

import { colors, space, type } from '@/theme/tokens';

import { Button } from './Button';
import { Sheet } from './Sheet';

export interface ConfirmSheetProps {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm(): void;
  onCancel(): void;
}

/**
 * Demande de confirmation (remplace Alert.alert, qui ne fonctionne pas sur le
 * web). onConfirm ne ferme pas la feuille : le parent repasse visible à false.
 */
export function ConfirmSheet({
  visible,
  title,
  message,
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  onConfirm,
  onCancel,
}: ConfirmSheetProps) {
  return (
    <Sheet visible={visible} onClose={onCancel} title={title} scroll={false}>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      <View style={styles.actions}>
        <Button label={confirmLabel} onPress={onConfirm} fullWidth />
        <Button label={cancelLabel} onPress={onCancel} variant="secondary" fullWidth />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  message: { ...type.body, color: colors.textDim },
  actions: { gap: space.sm, marginTop: space.xl },
});
