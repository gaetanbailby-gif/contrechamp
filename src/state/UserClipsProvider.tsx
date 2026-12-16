/**
 * Ajouts personnels : vidéos ajoutées à la main par l'utilisateur, stockées
 * uniquement sur l'appareil (clé "userClips"). Fusionnées au contenu par
 * ContentProvider (voir src/data/merge.ts).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { validateUserClip } from '../data/validate';
import type { UserClip } from '../types/content';
import { getJSON, setJSON } from './storage';

interface UserClipsContextValue {
  /** Du plus récent au plus ancien. */
  userClips: UserClip[];
  /** Crée l'ajout (id "user-…", createdAt = maintenant) ; clip.id reçoit le même id. */
  add(input: Omit<UserClip, 'id' | 'createdAt'>): UserClip;
  remove(id: string): void;
  clearAll(): void;
}

const UserClipsContext = createContext<UserClipsContextValue | null>(null);

/** Nouvel identifiant "user-<horodatage base36>-<aléa>". */
export function newUserClipId(now: number = Date.now()): string {
  const rand = Math.floor(Math.random() * 36 ** 4)
    .toString(36)
    .padStart(4, '0');
  return `user-${now.toString(36)}-${rand}`;
}

/** Liste lue du stockage : entrées invalides écartées, ids dédoublonnés. */
export function sanitizeUserClips(raw: unknown): UserClip[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: UserClip[] = [];
  for (const item of raw) {
    const uc = validateUserClip(item);
    if (!uc || seen.has(uc.id)) continue;
    seen.add(uc.id);
    out.push(uc);
  }
  return out;
}

export function UserClipsProvider({ children }: { children: ReactNode }) {
  const [userClips, setUserClips] = useState<UserClip[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getJSON<unknown>('userClips', []).then((raw) => {
      if (cancelled) return;
      const stored = sanitizeUserClips(raw);
      setUserClips((prev) => {
        if (prev.length === 0) return stored;
        const ids = new Set(prev.map((u) => u.id));
        return [...prev, ...stored.filter((u) => !ids.has(u.id))];
      });
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (loaded) void setJSON('userClips', userClips);
  }, [userClips, loaded]);

  const add = useCallback((input: Omit<UserClip, 'id' | 'createdAt'>): UserClip => {
    const id = newUserClipId();
    const created: UserClip = {
      ...input,
      id,
      createdAt: new Date().toISOString(),
      clip: { ...input.clip, id },
    };
    setUserClips((prev) => [created, ...prev]);
    return created;
  }, []);

  const remove = useCallback((id: string) => {
    setUserClips((prev) => prev.filter((u) => u.id !== id));
  }, []);

  const clearAll = useCallback(() => setUserClips([]), []);

  const value = useMemo<UserClipsContextValue>(
    () => ({ userClips, add, remove, clearAll }),
    [userClips, add, remove, clearAll],
  );

  return <UserClipsContext.Provider value={value}>{children}</UserClipsContext.Provider>;
}

export function useUserClips(): UserClipsContextValue {
  const ctx = useContext(UserClipsContext);
  if (!ctx) throw new Error('useUserClips() doit être utilisé à l’intérieur de <UserClipsProvider> (voir src/state/AppProviders.tsx).');
  return ctx;
}
