import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

/** Ouvre une URL dans le navigateur intégré (repli : navigateur système). */
export async function openInBrowser(url: string): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch {
    try {
      await Linking.openURL(url);
    } catch {
      // rien à faire
    }
  }
}

/**
 * Ouvre une URL en privilégiant l'application native (liens universels
 * Instagram / Facebook / TikTok), sinon le navigateur.
 */
export async function openInApp(url: string): Promise<void> {
  try {
    await Linking.openURL(url);
  } catch {
    await openInBrowser(url);
  }
}
