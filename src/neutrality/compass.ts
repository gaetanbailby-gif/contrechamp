/**
 * computeCompass — boussole personnelle, calculée UNIQUEMENT sur l'appareil
 * à partir des avis privés de l'utilisateur. N'influence jamais le fil.
 */
import type { Candidate, Content, RatingEntry, Topic } from '../types/content';
import { uniqueCandidates } from './feed';

export interface CompassEntry {
  candidate: Candidate;
  agree: number;
  neutral: number;
  disagree: number;
  total: number;
  /** (agree - disagree) / total, null si total = 0. */
  score: number | null;
}

export interface CompassOptions {
  /** Ne compter que les avis donnés à l'aveugle. */
  blindOnly?: boolean;
  /** Ne compter que les questions de ce thème (topic.themeId). */
  themeId?: string;
}

/**
 * Une entrée par candidat connu (y compris sans avis). Les avis portant sur un
 * candidat ou une question inconnus sont ignorés ; si plusieurs avis portent
 * sur le même couple (question, candidat), le dernier du tableau compte.
 * Tri : score décroissant, null à la fin, départage alphabétique (fr).
 */
export function computeCompass(content: Content, ratings: RatingEntry[], opts: CompassOptions = {}): CompassEntry[] {
  const candidates = uniqueCandidates(content);
  const topicById = new Map<string, Topic>();
  for (const t of content.topics ?? []) {
    if (t && !topicById.has(t.id)) topicById.set(t.id, t);
  }
  const entries = new Map<string, CompassEntry>();
  for (const candidate of candidates) {
    entries.set(candidate.id, { candidate, agree: 0, neutral: 0, disagree: 0, total: 0, score: null });
  }

  const latest = new Map<string, RatingEntry>();
  for (const r of ratings ?? []) {
    if (!r || !entries.has(r.candidateId)) continue;
    const topic = topicById.get(r.topicId);
    if (!topic) continue;
    if (opts.blindOnly && r.blind !== true) continue;
    if (opts.themeId && topic.themeId !== opts.themeId) continue;
    if (r.value !== 'agree' && r.value !== 'neutral' && r.value !== 'disagree') continue;
    latest.set(`${r.topicId}\u0000${r.candidateId}`, r);
  }

  for (const r of latest.values()) {
    const e = entries.get(r.candidateId);
    if (!e) continue;
    e[r.value] += 1;
    e.total += 1;
  }

  const out = [...entries.values()].map((e) => ({
    ...e,
    score: e.total > 0 ? (e.agree - e.disagree) / e.total : null,
  }));

  return out.sort((a, b) => {
    if (a.score === null && b.score !== null) return 1;
    if (b.score === null && a.score !== null) return -1;
    if (a.score !== null && b.score !== null && a.score !== b.score) return b.score - a.score;
    return a.candidate.name.localeCompare(b.candidate.name, 'fr') || (a.candidate.id < b.candidate.id ? -1 : 1);
  });
}
