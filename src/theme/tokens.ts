/**
 * Design tokens — Contrechamp.
 *
 * Principe de neutralité visuelle : l'interface est MONOCHROME (blanc sur
 * quasi-noir). Aucune couleur n'est associée à un candidat ou à un parti
 * (les couleurs politiques françaises couvrent presque tout le spectre).
 * Tous les candidats ont exactement le même traitement visuel : même avatar
 * (initiales sur gris), même typographie, même taille.
 *
 * Seule couleur "signal" : l'ambre, réservée aux avertissements
 * (mode démo, extrait non vérifié). Elle ne désigne jamais un candidat.
 */

export const colors = {
  bg: '#0A0A0C',
  surface: '#141418',
  surfaceRaised: '#1E1E24',
  surfacePressed: '#2A2A31',
  border: 'rgba(255,255,255,0.12)',
  borderStrong: 'rgba(255,255,255,0.28)',
  text: '#F5F5F7',
  textDim: 'rgba(245,245,247,0.70)',
  textFaint: 'rgba(245,245,247,0.45)',
  /** Accent = blanc. Les états "sélectionné" sont pleins, les autres en contour. */
  accent: '#F5F5F7',
  onAccent: '#0A0A0C',
  /** Avertissements uniquement (démo, non vérifié). */
  signal: '#FFB020',
  onSignal: '#1A1200',
  /** Voiles pour lisibilité du texte sur la vidéo. */
  scrimTop: ['rgba(0,0,0,0.72)', 'rgba(0,0,0,0)'] as const,
  scrimBottom: ['rgba(0,0,0,0)', 'rgba(0,0,0,0.85)'] as const,
  /** Avatar neutre identique pour tous les candidats. */
  avatarBg: '#3A3A42',
  avatarText: '#F5F5F7',
} as const;

export const space = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

/** Typographie système (SF Pro sur iOS). Tailles en points. */
export const type = {
  display: { fontSize: 30, lineHeight: 34, fontWeight: '800' as const, letterSpacing: -0.4 },
  title: { fontSize: 22, lineHeight: 27, fontWeight: '700' as const, letterSpacing: -0.2 },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '700' as const },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400' as const },
  bodyStrong: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
  callout: { fontSize: 14, lineHeight: 19, fontWeight: '400' as const },
  caption: { fontSize: 13, lineHeight: 17, fontWeight: '500' as const },
  micro: { fontSize: 11, lineHeight: 14, fontWeight: '600' as const },
} as const;

/** Cible tactile minimale (Apple HIG). */
export const HIT = 44;
