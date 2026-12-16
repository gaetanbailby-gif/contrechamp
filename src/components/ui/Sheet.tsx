import { useEffect, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius, space, type } from '@/theme/tokens';

import { IconButton } from './IconButton';

export interface SheetProps {
  visible: boolean;
  onClose(): void;
  title?: string;
  children: ReactNode;
  /** Contenu défilant (défaut true). */
  scroll?: boolean;
  /** Zone fixe sous le contenu (boutons). */
  footer?: ReactNode;
  /** Hauteur maximale en fraction de l'écran (défaut 0.85). */
  maxHeightRatio?: number;
}

/**
 * Feuille modale simple (Modal React Native) : voile, poignée, titre, bouton
 * fermer, contenu défilant. Fonctionne sur iOS, Android et web.
 */
export function Sheet({ visible, onClose, title, children, scroll = true, footer, maxHeightRatio = 0.85 }: SheetProps) {
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const [anim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!visible) {
      anim.setValue(0);
      return;
    }
    const a = Animated.timing(anim, {
      toValue: 1,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    a.start();
    return () => a.stop();
  }, [visible, anim]);

  const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [60, 0] });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Fermer"
        >
          <View style={styles.backdrop} />
        </Pressable>
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.panel,
            { maxHeight: winH * maxHeightRatio, paddingBottom: Math.max(insets.bottom, space.lg), transform: [{ translateY }] },
          ]}
        >
          <View style={styles.grabber} />
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header" numberOfLines={2}>
              {title ?? ''}
            </Text>
            <IconButton icon="close" onPress={onClose} accessibilityLabel="Fermer" variant="surface" size={18} />
          </View>
          {scroll ? (
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.content}
              indicatorStyle="white"
              keyboardShouldPersistTaps="handled"
            >
              {children}
            </ScrollView>
          ) : (
            <View style={styles.content}>{children}</View>
          )}
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  panel: {
    width: '100%',
    maxWidth: 600,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderBottomWidth: 0,
  },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.borderStrong,
    marginTop: space.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: space.xl,
    paddingRight: space.sm,
    paddingTop: space.xs,
  },
  title: { ...type.headline, color: colors.text, flex: 1 },
  scroll: { flexGrow: 0 },
  content: { paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: space.lg },
  footer: { paddingHorizontal: space.xl, paddingTop: space.sm, gap: space.sm },
});
