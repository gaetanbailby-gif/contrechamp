import { DarkTheme, Stack, ThemeProvider, type Theme } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppProviders } from '@/state/AppProviders';
import { useSettings } from '@/state/SettingsProvider';
import { colors } from '@/theme/tokens';

void SplashScreen.preventAutoHideAsync().catch(() => {
  // Déjà masqué (rechargement à chaud) ou indisponible (web) : sans conséquence.
});

/** Thème de navigation sombre forcé, aligné sur les tokens (interface monochrome). */
const NAV_THEME: Theme = {
  ...DarkTheme,
  dark: true,
  colors: {
    ...DarkTheme.colors,
    primary: colors.text,
    background: colors.bg,
    card: colors.bg,
    text: colors.text,
    border: colors.border,
    notification: colors.signal,
  },
};

const HEADER = {
  headerStyle: { backgroundColor: colors.bg },
  headerTintColor: colors.text,
  headerTitleStyle: { color: colors.text, fontWeight: '700' as const },
  headerShadowVisible: false,
  headerBackTitle: 'Retour',
  contentStyle: { backgroundColor: colors.bg },
};

/** Masque l'écran de lancement dès que les réglages sont chargés. */
function SplashGate() {
  const { ready } = useSettings();
  useEffect(() => {
    if (!ready) return;
    try {
      SplashScreen.hide();
    } catch {
      // Indisponible sur cette plateforme.
    }
  }, [ready]);
  return null;
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <AppProviders>
          <ThemeProvider value={NAV_THEME}>
            <SplashGate />
            <StatusBar style="light" />
            <Stack screenOptions={HEADER}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="reglages" options={{ presentation: 'modal', title: 'Réglages' }} />
              <Stack.Screen name="ajouter" options={{ presentation: 'modal', title: 'Ajouter une vidéo' }} />
              <Stack.Screen name="test-aveugle" options={{ presentation: 'fullScreenModal', title: 'Test à l’aveugle' }} />
              <Stack.Screen name="candidat/[id]" options={{ title: 'Candidat' }} />
            </Stack>
          </ThemeProvider>
        </AppProviders>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
});
