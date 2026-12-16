/**
 * État de session NON persisté (remis à zéro à chaque lancement), partagé
 * entre écrans via un petit store module + useSyncExternalStore.
 *
 * - muted : son coupé / activé pour tout le fil. Initialisé une seule fois à
 *   partir de settings.startMuted (SettingsProvider appelle initSessionMuted
 *   au premier chargement des réglages). Si l'utilisateur a déjà changé le son
 *   avant, initSessionMuted ne fait rien.
 */
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

type Listener = () => void;

// Sur le web, l'autoplay n'est autorisé par les navigateurs qu'en muet.
let muted: boolean = Platform.OS === 'web';
let initialized = false;
const listeners = new Set<Listener>();

function emit(): void {
  for (const l of listeners) l();
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSessionMuted(): boolean {
  return muted;
}

export function setSessionMuted(value: boolean): void {
  initialized = true;
  if (muted === value) return;
  muted = value;
  emit();
}

/** Valeur initiale tirée des réglages ; sans effet après la première initialisation ou un choix explicite. */
export function initSessionMuted(value: boolean): void {
  if (initialized) return;
  initialized = true;
  if (muted === value) return;
  muted = value;
  emit();
}

export function useSessionMuted(): [boolean, (value: boolean) => void] {
  const value = useSyncExternalStore(subscribe, getSessionMuted, getSessionMuted);
  return [value, setSessionMuted];
}

/** Réservé aux tests. */
export function __resetSessionForTests(initialMuted = false): void {
  muted = initialMuted;
  initialized = false;
  listeners.clear();
}
