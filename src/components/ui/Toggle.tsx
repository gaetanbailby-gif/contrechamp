import { Platform, Pressable, StyleSheet, Switch, View } from 'react-native';

import { colors } from '@/theme/tokens';

export interface ToggleProps {
  value: boolean;
  onValueChange(value: boolean): void;
  accessibilityLabel: string;
  disabled?: boolean;
}

const TRACK_W = 51;
const TRACK_H = 31;
const THUMB = 27;
const INSET = 2;

/**
 * Interrupteur monochrome (piste blanche + pastille sombre quand activé).
 * Natif : Switch du système. Web : le Switch de react-native-web est de style
 * Material (piste fine, pastille qui déborde), illisible avec ces couleurs ;
 * on dessine un interrupteur au format iOS (51 × 31), role="switch".
 */
export function Toggle({ value, onValueChange, accessibilityLabel, disabled = false }: ToggleProps) {
  if (Platform.OS === 'web') {
    return (
      <Pressable
        onPress={() => onValueChange(!value)}
        disabled={disabled}
        accessibilityRole="switch"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ checked: value, disabled }}
        {...({ 'aria-checked': value } as object)}
        hitSlop={8}
        style={({ pressed }) => [
          styles.track,
          value ? styles.trackOn : styles.trackOff,
          pressed && styles.pressed,
          disabled && styles.disabled,
        ]}
      >
        <View style={[styles.thumb, value ? styles.thumbOn : styles.thumbOff]} />
      </Pressable>
    );
  }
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
    />
  );
}

const styles = StyleSheet.create({
  track: {
    width: TRACK_W,
    height: TRACK_H,
    borderRadius: TRACK_H / 2,
    borderWidth: 1,
    justifyContent: 'center',
  },
  trackOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  trackOff: { backgroundColor: colors.surfacePressed, borderColor: colors.borderStrong },
  thumb: {
    position: 'absolute',
    top: INSET - 1,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
  },
  thumbOn: { left: TRACK_W - THUMB - INSET - 1, backgroundColor: colors.onAccent },
  thumbOff: { left: INSET - 1, backgroundColor: colors.text },
  pressed: { opacity: 0.85 },
  disabled: { opacity: 0.4 },
});
