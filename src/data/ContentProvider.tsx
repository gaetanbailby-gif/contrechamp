/**
 * ContentProvider — expose le contenu (fusionné avec les ajouts personnels).
 *
 * Doit être placé sous SettingsProvider et UserClipsProvider (voir
 * src/state/AppProviders.tsx). Recharge quand settings.contentUrl ou
 * settings.dataMode changent.
 *
 * Statuts :
 *  - 'loading' : chargement en cours (premier chargement ou reload()). Au tout
 *    premier chargement, `content` est un contenu VIDE (aucun candidat, aucune
 *    question) : l'UI doit afficher un indicateur. Pendant un reload, le
 *    contenu précédent reste exposé.
 *  - 'ready'   : contenu utilisable. Si le chargement distant a échoué, le
 *    contenu de repli (source 'cache' ou 'demo') est fourni et `error` explique
 *    l'échec (à afficher discrètement, ex. écran Transparence).
 *  - 'error'   : aucun contenu utilisable (cas extrême : démo embarquée invalide).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useSettings } from '../state/SettingsProvider';
import { useUserClips } from '../state/UserClipsProvider';
import type { Content } from '../types/content';
import { EMPTY_CONTENT, loadContent, type ContentSource } from './content-loader';
import { mergeUserClips } from './merge';

export interface ContentContextValue {
  /** Contenu fusionné avec les ajouts personnels. */
  content: Content;
  /** Sans les ajouts personnels. */
  baseContent: Content;
  status: 'loading' | 'ready' | 'error';
  source: ContentSource;
  error?: string;
  reload(): Promise<void>;
}

const ContentContext = createContext<ContentContextValue | null>(null);

interface LoadState {
  baseContent: Content;
  status: 'loading' | 'ready' | 'error';
  source: ContentSource;
  error?: string;
  /** Clé (mode + URL) des réglages pour lesquels ce résultat a été chargé. */
  key: string | null;
}

export function ContentProvider({ children }: { children: ReactNode }) {
  const { settings, ready: settingsReady } = useSettings();
  const { userClips } = useUserClips();
  const { contentUrl, dataMode } = settings;

  // Clé du chargement attendu : un changement de réglages relance le chargement.
  const loadKey = settingsReady ? `${dataMode}|${contentUrl ?? ''}` : null;
  const [state, setState] = useState<LoadState>({
    baseContent: EMPTY_CONTENT,
    status: 'loading',
    source: 'demo',
    key: null,
  });
  const requestId = useRef(0);

  /** Charge puis publie le résultat (l'état n'est modifié qu'après la réponse). */
  const fetchContent = useCallback(async (url: string | null, mode: 'auto' | 'demo', key: string) => {
    const id = ++requestId.current;
    const result = await loadContent({ contentUrl: url, dataMode: mode });
    if (id !== requestId.current) return; // résultat périmé
    const usable = result.content.topics.length > 0 || result.content.candidates.length > 0;
    setState({
      baseContent: result.content,
      status: usable ? 'ready' : 'error',
      source: result.source,
      error: result.error ?? (usable ? undefined : 'Aucun contenu disponible.'),
      key,
    });
  }, []);

  useEffect(() => {
    if (loadKey === null) return;
    void fetchContent(contentUrl, dataMode, loadKey);
  }, [loadKey, contentUrl, dataMode, fetchContent]);

  const reload = useCallback(() => {
    if (loadKey === null) return Promise.resolve();
    setState((prev) => (prev.status === 'loading' ? prev : { ...prev, status: 'loading' }));
    return fetchContent(contentUrl, dataMode, loadKey);
  }, [fetchContent, contentUrl, dataMode, loadKey]);

  // Tant que le résultat ne correspond pas aux réglages courants : chargement en cours
  // (le contenu précédent reste disponible pendant ce temps).
  const status = state.key === loadKey ? state.status : 'loading';

  const content = useMemo(() => mergeUserClips(state.baseContent, userClips), [state.baseContent, userClips]);

  const value = useMemo<ContentContextValue>(
    () => ({
      content,
      baseContent: state.baseContent,
      status,
      source: state.source,
      error: state.error,
      reload,
    }),
    [content, state, status, reload],
  );

  return <ContentContext.Provider value={value}>{children}</ContentContext.Provider>;
}

export function useContent(): ContentContextValue {
  const ctx = useContext(ContentContext);
  if (!ctx) {
    throw new Error('useContent() doit être utilisé à l’intérieur de <ContentProvider> (voir src/state/AppProviders.tsx).');
  }
  return ctx;
}
