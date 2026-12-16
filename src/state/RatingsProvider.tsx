/**
 * Avis privés de l'utilisateur (d'accord / mitigé / pas d'accord), stockés
 * uniquement sur l'appareil (clé "ratings"). Ils servent à la boussole
 * personnelle et ne modifient JAMAIS l'ordre ni le contenu du fil.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { RatingEntry, RatingValue } from '../types/content';
import { getJSON, setJSON } from './storage';

interface RatingsContextValue {
  ratings: RatingEntry[];
  getRating(topicId: string, candidateId: string): RatingEntry | undefined;
  /** value = null → efface l'avis. */
  rate(topicId: string, candidateId: string, value: RatingValue | null, blind?: boolean): void;
  clearAll(): void;
}

const RatingsContext = createContext<RatingsContextValue | null>(null);

function pairKey(topicId: string, candidateId: string): string {
  return `${topicId}\u0000${candidateId}`;
}

/** Normalise la liste lue du stockage : entrées invalides écartées, un avis par couple (le dernier gagne). */
export function sanitizeRatings(raw: unknown): RatingEntry[] {
  if (!Array.isArray(raw)) return [];
  const byPair = new Map<string, RatingEntry>();
  for (const r of raw) {
    if (typeof r !== 'object' || r === null) continue;
    const e = r as Record<string, unknown>;
    if (typeof e.topicId !== 'string' || typeof e.candidateId !== 'string') continue;
    if (e.value !== 'agree' && e.value !== 'neutral' && e.value !== 'disagree') continue;
    const key = pairKey(e.topicId, e.candidateId);
    byPair.delete(key);
    byPair.set(key, {
      topicId: e.topicId,
      candidateId: e.candidateId,
      value: e.value,
      at: typeof e.at === 'string' ? e.at : '',
      blind: e.blind === true,
    });
  }
  return [...byPair.values()];
}

/** Applique un avis à une liste (fonction pure). */
export function applyRating(
  ratings: RatingEntry[],
  topicId: string,
  candidateId: string,
  value: RatingValue | null,
  blind = false,
  at: string = new Date().toISOString(),
): RatingEntry[] {
  const rest = ratings.filter((r) => !(r.topicId === topicId && r.candidateId === candidateId));
  if (value === null) return rest;
  return [...rest, { topicId, candidateId, value, at, blind }];
}

export function RatingsProvider({ children }: { children: ReactNode }) {
  const [ratings, setRatings] = useState<RatingEntry[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getJSON<unknown>('ratings', []).then((raw) => {
      if (cancelled) return;
      const stored = sanitizeRatings(raw);
      // Avis donnés avant la fin du chargement : prioritaires.
      setRatings((prev) => {
        if (prev.length === 0) return stored;
        const keys = new Set(prev.map((r) => pairKey(r.topicId, r.candidateId)));
        return [...stored.filter((r) => !keys.has(pairKey(r.topicId, r.candidateId))), ...prev];
      });
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (loaded) void setJSON('ratings', ratings);
  }, [ratings, loaded]);

  const index = useMemo(() => {
    const m = new Map<string, RatingEntry>();
    for (const r of ratings) m.set(pairKey(r.topicId, r.candidateId), r);
    return m;
  }, [ratings]);

  const getRating = useCallback(
    (topicId: string, candidateId: string) => index.get(pairKey(topicId, candidateId)),
    [index],
  );

  const rate = useCallback((topicId: string, candidateId: string, value: RatingValue | null, blind = false) => {
    const at = new Date().toISOString();
    setRatings((prev) => applyRating(prev, topicId, candidateId, value, blind, at));
  }, []);

  const clearAll = useCallback(() => setRatings([]), []);

  const value = useMemo<RatingsContextValue>(
    () => ({ ratings, getRating, rate, clearAll }),
    [ratings, getRating, rate, clearAll],
  );

  return <RatingsContext.Provider value={value}>{children}</RatingsContext.Provider>;
}

export function useRatings(): RatingsContextValue {
  const ctx = useContext(RatingsContext);
  if (!ctx) throw new Error('useRatings() doit être utilisé à l’intérieur de <RatingsProvider> (voir src/state/AppProviders.tsx).');
  return ctx;
}
