import { createContext, useContext } from 'react';

import { space } from '@/theme/tokens';

/** Hauteur réservée par défaut en haut du lecteur à l'overlay de la question (avant mesure). */
export const DEFAULT_OVERLAY_TOP = 140;

/**
 * Zones du lecteur couvertes par l'overlay du slide (coordonnées du lecteur) :
 * `top` = bas du bloc question, `bottom` = hauteur du bloc candidat. Mesurées
 * par le slide (onLayout) et transmises par ClipPlayer ; null = estimation.
 */
export interface OverlayInsets {
  top: number;
  bottom: number;
  /**
   * Facultatif : hauteur de la seule colonne d'infos (gauche) et largeur de la
   * colonne d'actions (droite). Permet d'utiliser la hauteur à gauche de la
   * colonne d'actions quand c'est plus avantageux.
   */
  infoBottom?: number;
  railWidth?: number;
}

export const OverlayInsetsContext = createContext<OverlayInsets | null>(null);

/** Zones couvertes par l'overlay, ou une estimation prudente si non mesurées. */
export function useOverlayInsets(height: number): OverlayInsets {
  const ctx = useContext(OverlayInsetsContext);
  return ctx ?? { top: DEFAULT_OVERLAY_TOP, bottom: Math.round(height * 0.35) };
}

/** Position du bouton son : sous le bloc question. */
export function useMuteTop(): number {
  const ctx = useContext(OverlayInsetsContext);
  return (ctx?.top ?? DEFAULT_OVERLAY_TOP) + space.sm;
}
