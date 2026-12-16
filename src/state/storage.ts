/**
 * Stockage local JSON (AsyncStorage, fonctionne aussi sur le web).
 * Toutes les clés sont préfixées "contrechamp:v1:". Aucune fonction ne lève
 * d'exception : en cas d'erreur (stockage indisponible, JSON invalide…),
 * la lecture renvoie la valeur par défaut et l'écriture renvoie false.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const STORAGE_PREFIX = 'contrechamp:v1:';

/** Clés connues (§4.3). D'autres clés libres restent possibles. */
export type StorageKey = 'settings' | 'ratings' | 'userClips' | 'contentCache';

export function storageKey(key: string): string {
  return STORAGE_PREFIX + key;
}

/** Lit et parse une valeur JSON ; renvoie `fallback` si absente ou illisible. */
export async function getJSON<T>(key: StorageKey | (string & {}), fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(key));
    if (raw === null || raw === undefined) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** Sérialise et écrit une valeur JSON. Renvoie false en cas d'échec. */
export async function setJSON(key: StorageKey | (string & {}), value: unknown): Promise<boolean> {
  try {
    const raw = JSON.stringify(value);
    if (raw === undefined) return false;
    await AsyncStorage.setItem(storageKey(key), raw);
    return true;
  } catch {
    return false;
  }
}

/** Supprime une clé. Renvoie false en cas d'échec. */
export async function removeJSON(key: StorageKey | (string & {})): Promise<boolean> {
  try {
    await AsyncStorage.removeItem(storageKey(key));
    return true;
  } catch {
    return false;
  }
}
