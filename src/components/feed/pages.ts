import type { FeedSlide, FeedTopic } from '@/neutrality';
import type { Candidate } from '@/types/content';

/**
 * Pages horizontales d'une question : un slide par candidat ayant un extrait
 * (ordre de buildFeed), puis — s'il y a des candidats sans extrait et que le
 * réglage l'autorise — UNE carte récapitulative qui les nomme ensemble.
 */
export type FeedPage =
  | { kind: 'clip'; key: string; slide: FeedSlide }
  | { kind: 'absent'; key: string; candidates: readonly Candidate[] };

/** Clé de position de la carte récapitulative (à la place d'un id de candidat). */
export const SUMMARY_KEY = '__sans-extrait__';

export function topicPages(t: FeedTopic): FeedPage[] {
  const pages: FeedPage[] = t.slides.map((slide) => ({ kind: 'clip', key: slide.candidate.id, slide }));
  if (t.missing.length > 0) pages.push({ kind: 'absent', key: SUMMARY_KEY, candidates: t.missing });
  return pages;
}

export function pageCount(t: FeedTopic): number {
  return t.slides.length + (t.missing.length > 0 ? 1 : 0);
}

/**
 * Index de page d'une clé de position : id d'un candidat ayant un extrait →
 * son slide ; id d'un candidat sans extrait ou SUMMARY_KEY → la carte
 * récapitulative ; sinon -1.
 */
export function pageIndexOf(t: FeedTopic | undefined, key: string | undefined): number {
  if (!t || !key) return -1;
  const i = t.slides.findIndex((s) => s.candidate.id === key);
  if (i >= 0) return i;
  if (t.missing.length > 0 && (key === SUMMARY_KEY || t.missing.some((c) => c.id === key))) return t.slides.length;
  return -1;
}

/** Clé de position de la page `index` (id du candidat, ou SUMMARY_KEY). */
export function pageKeyAt(t: FeedTopic, index: number): string | undefined {
  if (index >= 0 && index < t.slides.length) return t.slides[index].candidate.id;
  if (index === t.slides.length && t.missing.length > 0) return SUMMARY_KEY;
  return undefined;
}
