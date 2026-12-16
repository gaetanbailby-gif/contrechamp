import { StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';

import { colors, HIT, radius, space, type } from '@/theme/tokens';

export interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  /** Aide affichée sous le champ (masquée si `error`). */
  hint?: string;
  error?: string | null;
  style?: StyleProp<ViewStyle>;
}

/** Champ texte libellé, monochrome, avec aide et message d'erreur. */
export function TextField({ label, hint, error, style, multiline, ...props }: TextFieldProps) {
  return (
    <View style={[styles.root, style]}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.textFaint}
        selectionColor={colors.text}
        cursorColor={colors.text}
        keyboardAppearance="dark"
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        multiline={multiline}
        style={[styles.input, multiline && styles.multiline, error ? styles.inputError : null]}
        {...props}
      />
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xs },
  label: { ...type.caption, color: colors.textDim },
  input: {
    ...type.body,
    color: colors.text,
    minHeight: HIT,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  multiline: { minHeight: 96, textAlignVertical: 'top', paddingTop: space.md },
  inputError: { borderColor: colors.signal },
  hint: { ...type.caption, color: colors.textFaint },
  error: { ...type.caption, color: colors.signal },
});
