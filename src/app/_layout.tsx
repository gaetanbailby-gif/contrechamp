import { setAudioModeAsync } from 'expo-audio';
import { DarkTheme, router, Stack, ThemeProvider, type Theme } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { IconButton } from '@/components/ui';
import { AppProviders } from '@/state/AppProviders';
import { useSettings } from '@/state/SettingsProvider';
import { colors } from '@/theme/tokens';

/**
 * Lien direct (ou rechargement) sur /reglages, /ajouter, /candidat/<id> : les
 * onglets sont montés dessous, pour qu'un retour soit toujours possible.
 */
export const unstable_settings = { initialRouteName: '(tabs)' };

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

/** Fermer une modale : retour si possible, sinon le fil (modale ouverte directement par lien). */
function closeModal() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

const MODAL_CLOSE = {
  headerLeft: () => <IconButton icon="close" accessibilityLabel="Fermer" onPress={closeModal} />,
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

/**
 * iOS : sans cela, le son des vidéos est coupé quand l'interrupteur « silencieux »
 * est activé. Pas de lecture en arrière-plan, et on se mélange aux autres sons.
 */
function useAudioSession() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    try {
      setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: false,
        interruptionMode: 'mixWithOthers',
      }).catch(() => {
        // Session audio indisponible : lecture par défaut du système.
      });
    } catch {
      // Module natif absent (ex. Expo Go ancien) : sans conséquence.
    }
  }, []);
}

export default function RootLayout() {
  useAudioSession();
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <AppProviders>
          <ThemeProvider value={NAV_THEME}>
            <SplashGate />
            <StatusBar style="light" />
            <Stack screenOptions={HEADER}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="reglages" options={{ presentation: 'modal', title: 'Réglages', ...MODAL_CLOSE }} />
              <Stack.Screen name="ajouter" options={{ presentation: 'modal', title: 'Ajouter une vidéo', ...MODAL_CLOSE }} />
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
