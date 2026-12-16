import { StyleSheet, Text, type TextProps } from 'react-native';

import { colors, type } from '@/theme/tokens';

export interface TypographyProps extends TextProps {
  /** Couleur atténuée (textDim). */
  dim?: boolean;
  /** Couleur très atténuée (textFaint). */
  faint?: boolean;
}

function tone(dim?: boolean, faint?: boolean) {
  if (faint) return styles.faint;
  if (dim) return styles.dim;
  return null;
}

/** Grand titre d'écran (30 pt, gras). Rôle « header ». */
export function Display({ style, dim, faint, ...props }: TypographyProps) {
  return <Text accessibilityRole="header" {...props} style={[styles.display, tone(dim, faint), style]} />;
}

/** Titre de section ou de feuille (22 pt). Rôle « header ». */
export function Title({ style, dim, faint, ...props }: TypographyProps) {
  return <Text accessibilityRole="header" {...props} style={[styles.title, tone(dim, faint), style]} />;
}

/** Intertitre (17 pt, gras). */
export function Headline({ style, dim, faint, ...props }: TypographyProps) {
  return <Text {...props} style={[styles.headline, tone(dim, faint), style]} />;
}

/** Texte courant (16 pt). `strong` = demi-gras. */
export function Body({ style, dim, faint, strong, ...props }: TypographyProps & { strong?: boolean }) {
  return <Text {...props} style={[strong ? styles.bodyStrong : styles.body, tone(dim, faint), style]} />;
}

/** Texte secondaire (14 pt). */
export function Callout({ style, dim, faint, ...props }: TypographyProps) {
  return <Text {...props} style={[styles.callout, tone(dim, faint), style]} />;
}

/** Légende (13 pt), atténuée par défaut (passer dim={false} pour du texte plein). */
export function Caption({ style, dim = true, faint, ...props }: TypographyProps) {
  return <Text {...props} style={[styles.caption, tone(dim, faint), style]} />;
}

const styles = StyleSheet.create({
  display: { ...type.display, color: colors.text },
  title: { ...type.title, color: colors.text },
  headline: { ...type.headline, color: colors.text },
  body: { ...type.body, color: colors.text },
  bodyStrong: { ...type.bodyStrong, color: colors.text },
  callout: { ...type.callout, color: colors.text },
  caption: { ...type.caption, color: colors.text },
  dim: { color: colors.textDim },
  faint: { color: colors.textFaint },
});
