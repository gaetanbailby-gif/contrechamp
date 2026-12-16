/**
 * Chargement du contenu : URL distante → cache local → démo embarquée.
 *
 * - settings.dataMode === 'demo' → démo embarquée (assets/data/demo.json).
 * - URL = settings.contentUrl ?? EXPO_PUBLIC_CONTENT_URL ?? (web : <baseUrl>/content.json
 *   SEULEMENT si le build a été fait avec EXPO_PUBLIC_HAS_CONTENT=1, c.-à-d. avec un
 *   public/content.json ; natif : aucune). Aucune URL → démo (et aucune requête 404
 *   inutile dans la console du navigateur).
 * - fetch (timeout 10 s) → validateContent → écrit le cache (clé "contentCache").
 * - Échec (réseau, HTTP, JSON ou contenu invalide) → cache (source 'cache', error)
 *   s'il provient de la MÊME URL, sinon démo (source 'demo', error). Un contenu
 *   invalide n'écrase jamais le cache.
 * - Web sans URL explicite et /content.json absent (404, ou page HTML renvoyée par
 *   le serveur de dev) : cas normal « pas encore de données réelles » → démo sans erreur.
 */
import { Platform } from 'react-native';

import demoJson from '../../assets/data/demo.json';
import { CONTENT_SCHEMA_VERSION, type Content } from '../types/content';
import { getJSON, setJSON } from '../state/storage';
import { validateContent } from './validate';

export type ContentSource = 'remote' | 'cache' | 'demo';

export interface LoadResult {
  content: Content;
  source: ContentSource;
  /** Message lisible si le chargement distant a échoué (contenu de repli fourni). */
  error?: string;
  /** Erreurs de validation non bloquantes (entrées écartées). */
  warnings?: string[];
  /** URL interrogée, le cas échéant. */
  url?: string | null;
}

export const FETCH_TIMEOUT_MS = 10_000;

export const EMPTY_CONTENT: Content = {
  meta: { schemaVersion: CONTENT_SCHEMA_VERSION, generatedAt: '', demo: false, title: 'Contrechamp' },
  candidates: [],
  themes: [],
  topics: [],
};

let demoCache: { content: Content; errors: string[] } | null = null;

/** Démo embarquée, validée une seule fois. */
export function getDemoContent(): Content {
  if (!demoCache) {
    const { content, errors } = validateContent(demoJson as unknown);
    demoCache = { content: content ?? { ...EMPTY_CONTENT, meta: { ...EMPTY_CONTENT.meta, demo: true } }, errors };
    if (!content) console.warn('[contrechamp] Démo embarquée invalide :', errors.slice(0, 5));
  }
  return demoCache.content;
}

/** Joint un baseUrl et un chemin sans double barre oblique. */
export function joinUrl(base: string, path: string): string {
  const b = base.replace(/\/+$/, '');
  const p = path.replace(/^\/+/, '');
  return `${b}/${p}`;
}

/** Configuration de build (variables d'environnement inlinées). */
export interface ContentEnv {
  publicContentUrl?: string;
  baseUrl?: string;
  /** true si le build web embarque un content.json (EXPO_PUBLIC_HAS_CONTENT=1). */
  hasBundledContent?: boolean;
}

function isTruthyFlag(v: string | undefined): boolean {
  return !!v && v !== '0' && v.toLowerCase() !== 'false';
}

export interface ResolveUrlInput {
  contentUrl: string | null;
  dataMode: 'auto' | 'demo';
}

/**
 * URL du contenu à charger. `explicit` = choisie par l'utilisateur ou la
 * configuration (et non l'URL web par défaut).
 */
export function resolveContentUrl(
  input: ResolveUrlInput,
  os: string = Platform.OS,
  env: ContentEnv = {
    publicContentUrl: process.env.EXPO_PUBLIC_CONTENT_URL,
    baseUrl: process.env.EXPO_BASE_URL,
    // Accès littéral obligatoire : la variable est inlinée au build.
    hasBundledContent: isTruthyFlag(process.env.EXPO_PUBLIC_HAS_CONTENT),
  },
): { url: string | null; explicit: boolean } {
  if (input.dataMode === 'demo') return { url: null, explicit: false };
  const fromSettings = input.contentUrl?.trim();
  if (fromSettings) return { url: fromSettings, explicit: true };
  const fromEnv = env.publicContentUrl?.trim();
  if (fromEnv) return { url: fromEnv, explicit: true };
  if (os === 'web' && env.hasBundledContent) return { url: joinUrl(env.baseUrl ?? '', 'content.json'), explicit: false };
  return { url: null, explicit: false };
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type FetchOutcome =
  | { ok: true; content: Content; warnings: string[] }
  | { ok: false; error: string; notFound: boolean };

/** Télécharge et valide un fichier de contenu. Ne lève jamais d'exception. */
export async function fetchContent(
  url: string,
  options: { timeoutMs?: number; fetchImpl?: FetchLike } = {},
): Promise<FetchOutcome> {
  const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;
  const doFetch: FetchLike = options.fetchImpl ?? ((u, init) => fetch(u, init));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await doFetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) {
      return { ok: false, error: `Le serveur a répondu ${res.status}.`, notFound: res.status === 404 };
    }
    const contentType = res.headers?.get?.('content-type') ?? '';
    const text = await res.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      // Un serveur SPA renvoie souvent index.html pour un fichier absent.
      const looksHtml = contentType.includes('text/html') || /^\s*</.test(text);
      return { ok: false, error: 'Le fichier de contenu n’est pas un JSON valide.', notFound: looksHtml };
    }
    const { content, errors } = validateContent(json);
    if (!content) {
      return { ok: false, error: `Contenu invalide : ${errors[0] ?? 'structure inattendue'}`, notFound: false };
    }
    return { ok: true, content, warnings: errors };
  } catch (e) {
    const aborted = controller.signal.aborted || (e instanceof Error && e.name === 'AbortError');
    return {
      ok: false,
      error: aborted
        ? `Délai dépassé (${Math.round(timeoutMs / 1000)} s) lors du chargement du contenu.`
        : 'Impossible de joindre le serveur de contenu.',
      notFound: false,
    };
  } finally {
    clearTimeout(timer);
  }
}

interface CacheRecord {
  savedAt: string;
  url: string;
  content: unknown;
}

/**
 * Contenu en cache (revalidé), ou null. Avec `url`, ne renvoie le cache que
 * s'il a été téléchargé depuis cette même URL (sinon ce serait présenter le
 * contenu d'une ancienne source comme une copie de la nouvelle).
 */
export async function readCachedContent(url?: string): Promise<Content | null> {
  const rec = await getJSON<CacheRecord | null>('contentCache', null);
  if (!rec || typeof rec !== 'object') return null;
  if (url !== undefined && rec.url !== url) return null;
  const { content } = validateContent(rec.content);
  return content;
}

export async function writeCachedContent(content: Content, url: string): Promise<boolean> {
  const rec: CacheRecord = { savedAt: new Date().toISOString(), url, content };
  return setJSON('contentCache', rec);
}

export interface LoadOptions extends ResolveUrlInput {
  os?: string;
  env?: ContentEnv;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}

/** Chargement complet selon les règles ci-dessus. Ne lève jamais d'exception. */
export async function loadContent(options: LoadOptions): Promise<LoadResult> {
  const { url, explicit } = resolveContentUrl(
    { contentUrl: options.contentUrl, dataMode: options.dataMode },
    options.os,
    options.env,
  );
  if (!url) return { content: getDemoContent(), source: 'demo', url: null };

  const outcome = await fetchContent(url, { fetchImpl: options.fetchImpl, timeoutMs: options.timeoutMs });
  if (outcome.ok) {
    await writeCachedContent(outcome.content, url);
    return {
      content: outcome.content,
      source: 'remote',
      url,
      warnings: outcome.warnings.length > 0 ? outcome.warnings : undefined,
    };
  }

  if (!explicit && outcome.notFound) {
    // Pas encore de données réelles publiées : démo, sans erreur.
    return { content: getDemoContent(), source: 'demo', url };
  }

  const cached = await readCachedContent(url);
  if (cached) return { content: cached, source: 'cache', error: outcome.error, url };
  return { content: getDemoContent(), source: 'demo', error: outcome.error, url };
}
