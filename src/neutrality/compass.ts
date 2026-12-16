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
  /** (agree - disagree) / total, null si total = 0. Ne pas afficher si !sufficient. */
  score: number | null;
  /** total >= MIN_COMPASS_RATINGS : assez d'avis pour afficher un score et classer. */
  sufficient: boolean;
  /**
   * Valeur de classement tenant compte du nombre d'avis :
   * (agree - disagree) / (total + COMPASS_SHRINK), null si !sufficient.
   * Un candidat noté une seule fois ne peut pas devancer un candidat noté souvent.
   */
  rankScore: number | null;
}

/** Nombre minimal d'avis pour afficher un score et classer le candidat. */
export const MIN_COMPASS_RATINGS = 3;
/** Avis « neutres » fictifs ajoutés au dénominateur du classement (prudence sur les petits échantillons). */
export const COMPASS_SHRINK = 3;

export interface CompassOptions {
  /** Ne compter que les avis donnés à l'aveugle. */
  blindOnly?: boolean;
  /** Ne compter que les questions de ce thème (topic.themeId). */
  themeId?: string;
}

/**
 * Une entrée par candidat connu (y compris sans avis). Les avis portant sur un
 * candidat ou une question inconnus sont ignorés.
 *
 * Un couple (question, candidat) peut avoir un avis donné dans le fil et un
 * avis donné à l'aveugle (stockés séparément). En mode blindOnly, seul l'avis
 * à l'aveugle compte ; sinon, l'avis le plus récent (champ `at`, puis position
 * dans le tableau) des deux. Un seul avis par couple est donc compté.
 *
 * Tri : d'abord les candidats ayant au moins MIN_COMPASS_RATINGS avis, par
 * rankScore décroissant (puis score, puis nom) ; ensuite tous les autres
 * (« pas assez d'avis », y compris sans avis) par ordre alphabétique (fr).
 */
export function computeCompass(content: Content, ratings: RatingEntry[], opts: CompassOptions = {}): CompassEntry[] {
  const candidates = uniqueCandidates(content);
  const topicById = new Map<string, Topic>();
  for (const t of content.topics ?? []) {
    if (t && !topicById.has(t.id)) topicById.set(t.id, t);
  }
  const entries = new Map<string, CompassEntry>();
  for (const candidate of candidates) {
    entries.set(candidate.id, {
      candidate,
      agree: 0,
      neutral: 0,
      disagree: 0,
      total: 0,
      score: null,
      sufficient: false,
      rankScore: null,
    });
  }

  const latest = new Map<string, RatingEntry>();
  for (const r of ratings ?? []) {
    if (!r || !entries.has(r.candidateId)) continue;
    const topic = topicById.get(r.topicId);
    if (!topic) continue;
    if (opts.blindOnly && r.blind !== true) continue;
    if (opts.themeId && topic.themeId !== opts.themeId) continue;
    if (r.value !== 'agree' && r.value !== 'neutral' && r.value !== 'disagree') continue;
    const key = `${r.topicId}\u0000${r.candidateId}`;
    const prev = latest.get(key);
    // Le plus récent gagne ; à date égale (ou absente), le dernier du tableau.
    if (prev && typeof prev.at === 'string' && typeof r.at === 'string' && prev.at > r.at) continue;
    latest.set(key, r);
  }

  for (const r of latest.values()) {
    const e = entries.get(r.candidateId);
    if (!e) continue;
    e[r.value] += 1;
    e.total += 1;
  }

  const out = [...entries.values()].map((e) => {
    const sufficient = e.total >= MIN_COMPASS_RATINGS;
    return {
      ...e,
      score: e.total > 0 ? (e.agree - e.disagree) / e.total : null,
      sufficient,
      rankScore: sufficient ? (e.agree - e.disagree) / (e.total + COMPASS_SHRINK) : null,
    };
  });

  const byName = (a: CompassEntry, b: CompassEntry) =>
    a.candidate.name.localeCompare(b.candidate.name, 'fr') || (a.candidate.id < b.candidate.id ? -1 : a.candidate.id > b.candidate.id ? 1 : 0);

  return out.sort((a, b) => {
    if (a.sufficient !== b.sufficient) return a.sufficient ? -1 : 1;
    if (a.sufficient && b.sufficient) {
      if (a.rankScore !== b.rankScore) return (b.rankScore ?? 0) - (a.rankScore ?? 0);
      if (a.score !== b.score) return (b.score ?? 0) - (a.score ?? 0);
    }
    return byName(a, b);
  });
}
