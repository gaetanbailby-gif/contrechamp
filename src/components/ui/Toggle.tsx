import { Platform, Switch } from 'react-native';

import { colors } from '@/theme/tokens';

export interface ToggleProps {
  value: boolean;
  onValueChange(value: boolean): void;
  accessibilityLabel: string;
  disabled?: boolean;
}

/** Interrupteur monochrome (piste blanche + pastille sombre quand activé). */
export function Toggle({ value, onValueChange, accessibilityLabel, disabled = false }: ToggleProps) {
  return (
    <Switch
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      trackColor={{ false: colors.surfacePressed, true: colors.accent }}
      thumbColor={value ? colors.onAccent : Platform.OS === 'ios' ? colors.text : colors.textDim}
      ios_backgroundColor={colors.surfacePressed}
      {...(Platform.OS === 'web' ? { activeThumbColor: colors.onAccent } : null)}
    />
  );
}
