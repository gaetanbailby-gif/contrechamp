import type { ReactElement, ReactNode } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type RefreshControlProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, space, type } from '@/theme/tokens';

/** Largeur maximale du contenu sur grand écran (web / iPad). */
export const SCREEN_MAX_WIDTH = 720;

export interface ScreenProps {
  children: ReactNode;
  /** Grand titre en tête de contenu (rôle « header »). */
  title?: string;
  subtitle?: string;
  /** Élément à droite du titre (ex. IconButton Réglages). */
  headerRight?: ReactNode;
  /** Contenu défilant (défaut true). */
  scroll?: boolean;
  /**
   * Bords qui reçoivent la marge de zone sûre (défaut ['top', 'bottom']).
   * Écran sous un en-tête de Stack (modales) : passer ['bottom'].
   * Dans un onglet natif iOS, l'inset bas inclut la barre d'onglets.
   */
  edges?: readonly ('top' | 'bottom')[];
  /** Padding horizontal du contenu (défaut 16). */
  padded?: boolean;
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  refreshControl?: ReactElement<RefreshControlProps>;
}

/** Conteneur d'écran : fond sombre, zones sûres, titre, défilement facultatif. */
export function Screen({
  children,
  title,
  subtitle,
  headerRight,
  scroll = true,
  edges = ['top', 'bottom'],
  padded = true,
  contentContainerStyle,
  style,
  refreshControl,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const top = edges.includes('top') ? insets.top : 0;
  const bottom = edges.includes('bottom') ? insets.bottom : 0;

  const header =
    title || headerRight ? (
      <View style={styles.header}>
        <View style={styles.headerTexts}>
          {title ? (
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
          ) : null}
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {headerRight}
      </View>
    ) : null;

  const inner = [styles.inner, padded && styles.padded];

  if (!scroll) {
    return (
      <View style={[styles.root, { paddingTop: top, paddingBottom: bottom }, style]}>
        <View style={[inner, styles.flex, contentContainerStyle]}>
          {header}
          {children}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, style]}>
      <ScrollView
        style={styles.flex}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        indicatorStyle="white"
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl}
        contentContainerStyle={[{ paddingTop: top + space.sm, paddingBottom: bottom + space.xxl }, styles.scrollContent]}
      >
        <View style={[inner, contentContainerStyle]}>
          {header}
          {children}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  inner: { width: '100%', maxWidth: SCREEN_MAX_WIDTH, alignSelf: 'center' },
  padded: { paddingHorizontal: space.lg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingTop: Platform.OS === 'web' ? space.lg : space.sm,
    paddingBottom: space.md,
  },
  headerTexts: { flex: 1, gap: space.xs },
  title: { ...type.display, color: colors.text },
  subtitle: { ...type.callout, color: colors.textDim },
});
