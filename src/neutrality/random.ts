/**
 * Aléatoire DÉTERMINISTE pour le moteur de neutralité.
 *
 * Tout ce qui ressemble à du hasard dans le fil (mélange des questions,
 * départage du candidat « en tête », ordre des vues croisées) dérive d'une
 * graine textuelle explicite : mêmes entrées → même résultat, sur tous les
 * appareils. Aucune donnée d'usage n'intervient.
 */

/** FNV-1a 32 bits (non signé) sur les unités UTF-16 de la chaîne. */
export function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Générateur pseudo-aléatoire mulberry32 : renvoie des nombres dans [0, 1). */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mélange de Fisher-Yates piloté par une graine textuelle. Ne mute pas l'entrée. */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const out = items.slice();
  const rand = mulberry32(hashString(seed));
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/** Graine du jour, 'YYYY-MM-DD' en heure LOCALE de l'appareil. */
export function dailySeed(date: Date = new Date()): string {
  const y = String(date.getFullYear()).padStart(4, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
