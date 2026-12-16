import { space } from '@/theme/tokens';

/** Largeur de la colonne d'actions à droite du slide. */
export const RAIL_WIDTH = 64;
/** Marge horizontale des overlays. */
export const OVERLAY_PAD = space.lg;
/** Délai de l'avance automatique (ms). */
export const AUTO_ADVANCE_MS = 3500;

/**
 * Largeur de la colonne du fil : plein écran sur téléphone ; sur grand écran
 * web, une colonne au format portrait centrée (comme une app mobile).
 */
export function feedColumnWidth(width: number, height: number, isWeb: boolean): number {
  if (!isWeb || width <= 700) return width;
  return Math.round(Math.min(width, 560, Math.max(420, height * 0.62)));
}
