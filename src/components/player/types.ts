import type { Clip } from '@/types/content';

/** Contrat public du lecteur (docs/ARCHITECTURE.md §4.4). */
export interface ClipPlayerProps {
  clip: Clip;
  /** Slide visible et au repos : peut charger/lire. false → poster seul (aucune WebView montée). */
  active: boolean;
  /** Contrôlé par le parent. */
  paused: boolean;
  muted: boolean;
  width: number;
  /** Zone disponible (plein écran du slide). */
  height: number;
  onTogglePause(): void;
  onToggleMute(): void;
  /** Fin de l'extrait (end atteint, ou fin de la vidéo). Appelé une seule fois par lecture. */
  onEnded?(): void;
  onError?(message: string): void;
  /**
   * Facultatif (extension du contrat) : signale l'ouverture / la fermeture du
   * mode interactif Instagram/Facebook (« Lire ici »). Le parent peut s'en
   * servir pour masquer son overlay pendant que le cadre intégré est ouvert.
   */
  onInteractiveChange?(interactive: boolean): void;
}

/** Props communes des lecteurs internes (montés uniquement quand active = true). */
export interface InnerPlayerProps {
  clip: Clip;
  paused: boolean;
  muted: boolean;
  width: number;
  height: number;
  onTogglePause(): void;
  onToggleMute(): void;
  onEnded?(): void;
  onError?(message: string): void;
}
