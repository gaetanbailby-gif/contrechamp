/**
 * Réglages de l'utilisateur, persistés localement (clé "settings").
 * Ils ne quittent jamais l'appareil.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import type { TopicOrder } from '../neutrality/feed';
import { initSessionMuted } from './session';
import { getJSON, setJSON } from './storage';

export interface Settings {
  /** Défaut 'recent'. */
  topicOrder: TopicOrder;
  /** Défaut [] (= tous les thèmes). */
  themeFilter: string[];
  /** Défaut true. */
  showEmptyPositions: boolean;
  /** Défaut true. */
  autoplay: boolean;
  /** Défaut false (toujours true sur le web, voir readSettings). */
  startMuted: boolean;
  /** Défaut false : à la fin d'un extrait, passer au candidat suivant. */
  autoAdvance: boolean;
  /** Défaut null. */
  contentUrl: string | null;
  /** Défaut 'auto'. */
  dataMode: 'auto' | 'demo';
  /** Défaut false. */
  onboardingDone: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  topicOrder: 'recent',
  themeFilter: [],
  showEmptyPositions: true,
  autoplay: true,
  startMuted: false,
  autoAdvance: false,
  contentUrl: null,
  dataMode: 'auto',
  onboardingDone: false,
};

/** Normalise une valeur lue du stockage (champ invalide → valeur par défaut). */
export function sanitizeSettings(raw: unknown): Settings {
  const s: Record<string, unknown> = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
  return {
    topicOrder: s.topicOrder === 'recent' || s.topicOrder === 'theme' || s.topicOrder === 'shuffle' ? s.topicOrder : DEFAULT_SETTINGS.topicOrder,
    themeFilter: Array.isArray(s.themeFilter)
      ? [...new Set(s.themeFilter.filter((x): x is string => typeof x === 'string'))]
      : DEFAULT_SETTINGS.themeFilter,
    showEmptyPositions: bool(s.showEmptyPositions, DEFAULT_SETTINGS.showEmptyPositions),
    autoplay: bool(s.autoplay, DEFAULT_SETTINGS.autoplay),
    startMuted: bool(s.startMuted, DEFAULT_SETTINGS.startMuted),
    autoAdvance: bool(s.autoAdvance, DEFAULT_SETTINGS.autoAdvance),
    contentUrl: typeof s.contentUrl === 'string' && s.contentUrl.trim() !== '' ? s.contentUrl.trim() : null,
    dataMode: s.dataMode === 'demo' ? 'demo' : 'auto',
    onboardingDone: bool(s.onboardingDone, DEFAULT_SETTINGS.onboardingDone),
  };
}

/**
 * Réglages tels qu'exposés à l'app. Sur le web, startMuted est forcé à true
 * à la lecture : les navigateurs bloquent la lecture automatique avec le son.
 * (La valeur stockée n'est pas modifiée.)
 */
export function readSettings(stored: Settings, os: string = Platform.OS): Settings {
  return os === 'web' && !stored.startMuted ? { ...stored, startMuted: true } : stored;
}

interface SettingsContextValue {
  settings: Settings;
  ready: boolean;
  update(patch: Partial<Settings>): void;
  reset(): void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  // Modifications faites avant la fin du chargement : réappliquées par-dessus.
  const pendingPatch = useRef<Partial<Settings> | null>(null);
  const loadedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    getJSON<unknown>('settings', null).then((raw) => {
      if (cancelled) return;
      const loaded = sanitizeSettings({ ...sanitizeSettings(raw), ...(pendingPatch.current ?? {}) });
      pendingPatch.current = null;
      loadedRef.current = true;
      setStored(loaded);
      setReady(true);
      initSessionMuted(readSettings(loaded).startMuted);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (ready) void setJSON('settings', stored);
  }, [stored, ready]);

  const update = useCallback((patch: Partial<Settings>) => {
    if (!loadedRef.current) pendingPatch.current = { ...(pendingPatch.current ?? {}), ...patch };
    setStored((prev) => sanitizeSettings({ ...prev, ...patch }));
  }, []);

  const reset = useCallback(() => {
    if (!loadedRef.current) pendingPatch.current = { ...DEFAULT_SETTINGS };
    setStored(DEFAULT_SETTINGS);
  }, []);

  const value = useMemo<SettingsContextValue>(
    () => ({ settings: readSettings(stored), ready, update, reset }),
    [stored, ready, update, reset],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings() doit être utilisé à l’intérieur de <SettingsProvider> (voir src/state/AppProviders.tsx).');
  return ctx;
}
