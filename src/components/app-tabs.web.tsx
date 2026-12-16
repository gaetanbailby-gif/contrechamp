import Ionicons from '@expo/vector-icons/Ionicons';
import { TabList, TabSlot, TabTrigger, Tabs, type TabListProps, type TabTriggerSlotProps } from 'expo-router/ui';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { IconName } from '@/components/ui';
import { colors, space, type } from '@/theme/tokens';

/** Hauteur de la barre d'onglets web (hors zone sûre). */
const WEB_TAB_BAR_HEIGHT = 56;

/**
 * Onglets web (expo-router/ui) : contenu au-dessus, barre d'onglets sombre en
 * bas, dans le flux (le contenu n'est jamais masqué par la barre).
 */
export default function AppTabs() {
  return (
    <Tabs style={styles.root}>
      <TabSlot style={styles.slot} />
      <TabList asChild>
        <TabBar>
          <TabTrigger name="index" href="/" asChild>
            <TabButton icon="play-circle-outline" iconFocused="play-circle">
              Fil
            </TabButton>
          </TabTrigger>
          <TabTrigger name="themes" href="/themes" asChild>
            <TabButton icon="grid-outline" iconFocused="grid">
              Thèmes
            </TabButton>
          </TabTrigger>
          <TabTrigger name="boussole" href="/boussole" asChild>
            <TabButton icon="compass-outline" iconFocused="compass">
              Boussole
            </TabButton>
          </TabTrigger>
          <TabTrigger name="transparence" href="/transparence" asChild>
            <TabButton icon="shield-checkmark-outline" iconFocused="shield-checkmark">
              Transparence
            </TabButton>
          </TabTrigger>
        </TabBar>
      </TabList>
    </Tabs>
  );
}

type TabButtonProps = Omit<TabTriggerSlotProps, 'ref' | 'children'> &
  Pick<ComponentProps<typeof Pressable>, 'ref'> & {
    children: string;
    icon: IconName;
    iconFocused: IconName;
  };

function TabButton({ children, isFocused, icon, iconFocused, ...props }: TabButtonProps) {
  const color = isFocused ? colors.text : colors.textFaint;
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityLabel={children}
      accessibilityState={{ selected: !!isFocused }}
      style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
    >
      <Ionicons name={isFocused ? iconFocused : icon} size={23} color={color} />
      <Text style={[styles.label, { color }]} numberOfLines={1}>
        {children}
      </Text>
    </Pressable>
  );
}

function TabBar({ children, style, ...props }: TabListProps) {
  const insets = useSafeAreaInsets();
  return (
    <View {...props} accessibilityRole="tablist" style={[style, styles.bar, { paddingBottom: insets.bottom }]}>
      <View style={styles.inner}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  slot: { flex: 1 },
  bar: {
    flexDirection: 'column',
    alignItems: 'center',
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  inner: {
    height: WEB_TAB_BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'stretch',
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingTop: space.xs,
  },
  pressed: { opacity: 0.6 },
  label: { ...type.micro, fontSize: 10.5, letterSpacing: 0.1 },
});
