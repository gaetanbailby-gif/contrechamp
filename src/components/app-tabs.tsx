import { NativeTabs } from 'expo-router/native-tabs';

import { colors } from '@/theme/tokens';

/**
 * Onglets natifs (UITabBar iOS / barre Material Android), thème sombre.
 * Icônes : SF Symbols sur iOS, Material Symbols sur Android.
 *
 * Fil : `disableAutomaticContentInsets` — le pager gère lui-même les zones
 * sûres (sinon iOS décale le contenu de la FlatList paginée).
 */
export default function AppTabs() {
  return (
    <NativeTabs
      backgroundColor={colors.bg}
      blurEffect="systemChromeMaterialDark"
      tintColor={colors.text}
      iconColor={{ default: colors.textFaint, selected: colors.text }}
      labelStyle={{ default: { color: colors.textFaint }, selected: { color: colors.text } }}
      indicatorColor={colors.surfaceRaised}
      rippleColor={colors.surfacePressed}
      shadowColor={colors.border}
    >
      <NativeTabs.Trigger name="index" disableAutomaticContentInsets contentStyle={{ backgroundColor: colors.bg }}>
        <NativeTabs.Trigger.Label>Fil</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'play.rectangle.on.rectangle', selected: 'play.rectangle.on.rectangle.fill' }}
          md="smart_display"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="themes" contentStyle={{ backgroundColor: colors.bg }}>
        <NativeTabs.Trigger.Label>Thèmes</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'square.grid.2x2', selected: 'square.grid.2x2.fill' }} md="grid_view" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="boussole" contentStyle={{ backgroundColor: colors.bg }}>
        <NativeTabs.Trigger.Label>Boussole</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'safari', selected: 'safari.fill' }} md="explore" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="transparence" contentStyle={{ backgroundColor: colors.bg }}>
        <NativeTabs.Trigger.Label>Transparence</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'checkmark.shield', selected: 'checkmark.shield.fill' }} md="verified_user" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
