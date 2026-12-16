import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/** Retour haptique léger (ignoré sur le web et en cas d'indisponibilité). */
export function hapticSelection(): void {
  if (Platform.OS === 'web') return;
  try {
    void Haptics.selectionAsync().catch(() => {});
  } catch {
    // Module indisponible : sans conséquence.
  }
}

/** Retour haptique « impact » (validation d'un avis). */
export function hapticImpact(): void {
  if (Platform.OS === 'web') return;
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  } catch {
    // Module indisponible : sans conséquence.
  }
}
