/**
 * État de session NON persisté (remis à zéro à chaque lancement), partagé
 * entre écrans via un petit store module + useSyncExternalStore.
 *
 * - muted : son coupé / activé pour tout le fil. Initialisé une seule fois à
 *   partir de settings.startMuted (SettingsProvider appelle initSessionMuted
 *   au premier chargement des réglages). Si l'utilisateur a déjà changé le son
 *   avant, initSessionMuted ne fait rien.
 * - seed : graine du jour (dailySeed) PARTAGÉE par le fil, la Transparence et
 *   le test à l'aveugle, pour que le rapport « en tête » décrive exactement le
 *   fil affiché. Elle est recalculée quand l'app revient au premier plan
 *   (AppState 'active') ou via refreshSessionSeed() ; les abonnés ne sont
 *   notifiés que si la date a changé. Un écran qui ne doit pas changer
 *   d'ordre en cours d'utilisation (test à l'aveugle) lit la graine une fois
 *   à l'ouverture (refreshSessionSeed()).
 */
import { useSyncExternalStore } from 'react';
import { AppState, Platform, type NativeEventSubscription } from 'react-native';

import { dailySeed } from '../neutrality/random';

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

// ---------------------------------------------------------------------------
// Graine du jour partagée.

let seed: string = dailySeed();
const seedListeners = new Set<Listener>();
let appStateSub: NativeEventSubscription | null = null;
let now: () => Date = () => new Date();

export function getSessionSeed(): string {
  return seed;
}

/** Recalcule la graine du jour ; notifie les abonnés seulement si elle a changé. Renvoie la graine courante. */
export function refreshSessionSeed(): string {
  const next = dailySeed(now());
  if (next !== seed) {
    seed = next;
    for (const l of seedListeners) l();
  }
  return seed;
}

function subscribeSeed(listener: Listener): () => void {
  seedListeners.add(listener);
  if (!appStateSub && typeof AppState?.addEventListener === 'function') {
    appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshSessionSeed();
    });
  }
  // Rattrape un changement de date survenu avant l'abonnement.
  refreshSessionSeed();
  return () => {
    seedListeners.delete(listener);
    if (seedListeners.size === 0 && appStateSub) {
      appStateSub.remove();
      appStateSub = null;
    }
  };
}

/** Graine du jour partagée (identique sur tous les écrans), mise à jour au retour au premier plan. */
export function useDailySeed(): string {
  return useSyncExternalStore(subscribeSeed, getSessionSeed, getSessionSeed);
}

/** Réservé aux tests. */
export function __resetSessionForTests(initialMuted = false, clock?: () => Date): void {
  muted = initialMuted;
  initialized = false;
  listeners.clear();
  now = clock ?? (() => new Date());
  seed = dailySeed(now());
  seedListeners.clear();
  appStateSub?.remove();
  appStateSub = null;
}
