/**
 * Petites fonctions pures partagées par les écrans secondaires.
 */
import type { CandidateStatus, Content, Position, Topic } from '@/types/content';

/** Minuscules sans accents ni espaces superflus (recherche insensible aux accents). */
export function normalizeSearch(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** true si tous les mots de la requête figurent dans le texte (insensible aux accents). */
export function matchesSearch(text: string, query: string): boolean {
  const q = normalizeSearch(query);
  if (q === '') return true;
  const t = normalizeSearch(text);
  return q.split(' ').every((word) => t.includes(word));
}

const STATUS_LABELS: Record<CandidateStatus, string> = {
  official: 'Officiel',
  declared: 'Déclaré(e)',
  potential: 'Pressenti(e)',
  withdrawn: 'Retiré(e)',
};

export function statusLabel(status: CandidateStatus): string {
  return STATUS_LABELS[status] ?? status;
}

/** « 1 question », « 3 questions », « 0 question ». */
export function plural(n: number, singular: string, pluralForm?: string): string {
  return `${n} ${n <= 1 ? singular : (pluralForm ?? `${singular}s`)}`;
}

/** Score de boussole : 0.42 → « +42 », -0.1 → « −10 », null → « — ». */
export function formatScore(score: number | null): string {
  if (score === null || !Number.isFinite(score)) return '—';
  const v = Math.round(score * 100);
  if (v > 0) return `+${v}`;
  if (v < 0) return `−${Math.abs(v)}`;
  return '0';
}

/** Positions illustrées par au moins un extrait, candidats connus uniquement. */
export function illustratedPositions(topic: Topic, knownCandidateIds: ReadonlySet<string>): Position[] {
  const seen = new Set<string>();
  const out: Position[] = [];
  for (const p of topic.positions ?? []) {
    if (!p || !knownCandidateIds.has(p.candidateId) || seen.has(p.candidateId)) continue;
    if (!Array.isArray(p.clips) || p.clips.length === 0) continue;
    seen.add(p.candidateId);
    out.push(p);
  }
  return out;
}

/** Questions affichables (au moins une position illustrée), avec leurs positions. */
export function displayableTopics(content: Content): { topic: Topic; positions: Position[] }[] {
  const known = new Set(content.candidates.map((c) => c.id));
  const out: { topic: Topic; positions: Position[] }[] = [];
  for (const topic of content.topics) {
    const positions = illustratedPositions(topic, known);
    if (positions.length > 0) out.push({ topic, positions });
  }
  return out;
}

/** Libellés triés (fr). */
export function byLabel<T>(items: readonly T[], label: (item: T) => string): T[] {
  return [...items].sort((a, b) => label(a).localeCompare(label(b), 'fr'));
}

/** Prochaine valeur de settings.themeFilter quand on (dés)active un thème. [] = tous. */
export function toggleThemeFilter(filter: readonly string[], allIds: readonly string[], id: string, enabled: boolean): string[] {
  const current = filter.length === 0 ? [...allIds] : filter.filter((x) => allIds.includes(x));
  const next = enabled ? [...new Set([...current, id])] : current.filter((x) => x !== id);
  if (allIds.every((x) => next.includes(x))) return [];
  return next;
}

/** true si le thème est inclus dans le fil. */
export function isThemeEnabled(filter: readonly string[], id: string): boolean {
  return filter.length === 0 || filter.includes(id);
}

/** Validation simple d'une adresse https. */
export function isHttpsUrl(value: string): boolean {
  return /^https:\/\/[^\s/$.?#][^\s]*$/i.test(value.trim());
}
