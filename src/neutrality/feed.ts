/**
 * buildFeed — construit le fil à partir du contenu, sans AUCUN signal d'usage.
 *
 * Entrées : le contenu et les choix explicites de l'utilisateur (ordre, filtre
 * de thèmes, affichage des candidats sans extrait) + une graine (la date du
 * jour). Les avis de l'utilisateur ne sont jamais une entrée de ce module.
 *
 * Règles (docs/ARCHITECTURE.md §1.1 et §4.1) :
 *  - questions sans aucune position illustrée (≥ 1 clip) ignorées ; positions
 *    d'un candidat inconnu ignorées ; une seule position par candidat et par
 *    question (la première rencontrée) ;
 *  - ordre des questions : 'recent' | 'theme' | 'shuffle' ;
 *  - candidat « en tête » : équilibrage glouton (celui qui a ouvert le moins
 *    de questions jusque-là), départage par le plus petit
 *    hashString(seed|topic.id|candidate.id). Il est choisi parmi les candidats
 *    NON retirés ayant un extrait ; un candidat retiré n'ouvre une question que
 *    si aucun candidat actif n'y a d'extrait ;
 *  - slides = uniquement les candidats ayant un extrait : la tête, puis les
 *    autres candidats actifs mélangés (seed|topic.id), puis les candidats
 *    retirés mélangés avec la même graine ;
 *  - missing = candidats non retirés sans extrait, par ordre alphabétique du
 *    nom (fr) — vide si showEmptyPositions vaut false. Le fil les présente
 *    groupés sur une seule carte neutre (pas un slide chacun).
 *
 * Fonction pure et déterministe : ne mute jamais son entrée.
 */
import type { Candidate, Content, Position, Theme, Topic } from '../types/content';
import { hashString, seededShuffle } from './random';

export type TopicOrder = 'recent' | 'theme' | 'shuffle';

export interface FeedSlide {
  candidate: Candidate;
  /** Toujours une position avec au moins un extrait. */
  position: Position;
}

export interface FeedTopic {
  topic: Topic;
  theme: Theme | undefined;
  /** Candidats ayant un extrait sur cette question ; slides[0] = candidat en tête. */
  slides: FeedSlide[];
  /**
   * Candidats non retirés SANS extrait sur cette question, par ordre
   * alphabétique du nom (fr). Vide si showEmptyPositions vaut false.
   */
  missing: Candidate[];
  leadCandidateId: string;
}

export interface BuildFeedOptions {
  order: TopicOrder;
  /** Ex. dailySeed(). */
  seed: string;
  /** Vide / absent = tous les thèmes. */
  themeFilter?: string[];
  /** Défaut true. */
  showEmptyPositions?: boolean;
}

interface EligibleTopic {
  topic: Topic;
  theme: Theme | undefined;
  /** candidateId → position (au moins un clip, candidat connu). */
  positions: Map<string, Position>;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** updatedAt décroissant puis id croissant. */
function compareRecent(a: Topic, b: Topic): number {
  const byDate = compareStrings(b.updatedAt ?? '', a.updatedAt ?? '');
  return byDate !== 0 ? byDate : compareStrings(a.id, b.id);
}

/** Nom (localeCompare 'fr'), puis id : ordre alphabétique déterministe. */
export function compareByName(a: Candidate, b: Candidate): number {
  return a.name.localeCompare(b.name, 'fr') || compareStrings(a.id, b.id);
}

/** Candidats connus, dédoublonnés par id (premier gardé), dans l'ordre du fichier. */
export function uniqueCandidates(content: Content): Candidate[] {
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const c of content.candidates ?? []) {
    if (!c || typeof c.id !== 'string' || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push(c);
  }
  return out;
}

/** Positions retenues d'un Topic : candidat connu, ≥ 1 clip, une par candidat. */
export function eligiblePositions(topic: Topic, knownCandidateIds: ReadonlySet<string>): Map<string, Position> {
  const map = new Map<string, Position>();
  for (const p of topic.positions ?? []) {
    if (!p || !knownCandidateIds.has(p.candidateId)) continue;
    if (!Array.isArray(p.clips) || p.clips.length === 0) continue;
    if (map.has(p.candidateId)) continue;
    map.set(p.candidateId, p);
  }
  return map;
}

export function buildFeed(content: Content, options: BuildFeedOptions): FeedTopic[] {
  const { order, seed } = options;
  const showEmpty = options.showEmptyPositions ?? true;
  const themeFilter = options.themeFilter && options.themeFilter.length > 0 ? new Set(options.themeFilter) : null;

  const candidates = uniqueCandidates(content);
  const knownIds = new Set(candidates.map((c) => c.id));
  const themeById = new Map<string, Theme>();
  for (const t of content.themes ?? []) {
    if (t && !themeById.has(t.id)) themeById.set(t.id, t);
  }

  // 1. Questions éligibles (et filtrées par thème).
  const seenTopicIds = new Set<string>();
  const eligible: EligibleTopic[] = [];
  for (const topic of content.topics ?? []) {
    if (!topic || seenTopicIds.has(topic.id)) continue;
    seenTopicIds.add(topic.id);
    if (themeFilter && !themeFilter.has(topic.themeId)) continue;
    const positions = eligiblePositions(topic, knownIds);
    if (positions.size === 0) continue;
    eligible.push({ topic, theme: themeById.get(topic.themeId), positions });
  }

  // 2. Ordre des questions (choisi par l'utilisateur, explicable).
  let ordered: EligibleTopic[];
  switch (order) {
    case 'theme': {
      ordered = eligible.slice().sort((a, b) => {
        // Thème inconnu : après les thèmes connus, groupé par themeId.
        if (!a.theme !== !b.theme) return a.theme ? -1 : 1;
        const la = a.theme?.label ?? a.topic.themeId;
        const lb = b.theme?.label ?? b.topic.themeId;
        const byLabel = la.localeCompare(lb, 'fr');
        if (byLabel !== 0) return byLabel;
        const byThemeId = compareStrings(a.topic.themeId, b.topic.themeId);
        return byThemeId !== 0 ? byThemeId : compareRecent(a.topic, b.topic);
      });
      break;
    }
    case 'shuffle':
      ordered = seededShuffle(eligible, seed);
      break;
    case 'recent':
    default:
      ordered = eligible.slice().sort((a, b) => compareRecent(a.topic, b.topic));
      break;
  }

  // 3. Candidat en tête (équilibrage glouton) + ordre des vues croisées.
  const leadCounts = new Map<string, number>(candidates.map((c) => [c.id, 0]));
  const feed: FeedTopic[] = [];

  for (const { topic, theme, positions } of ordered) {
    const withClip = candidates.filter((c) => positions.has(c.id));
    const active = withClip.filter((c) => c.status !== 'withdrawn');
    const withdrawn = withClip.filter((c) => c.status === 'withdrawn');
    // Un candidat retiré n'ouvre une question que si aucun candidat actif n'y a d'extrait.
    const leadPool = active.length > 0 ? active : withdrawn;

    let lead = leadPool[0];
    let leadCount = Infinity;
    let leadHash = Infinity;
    for (const c of leadPool) {
      const count = leadCounts.get(c.id) ?? 0;
      const h = hashString(`${seed}|${topic.id}|${c.id}`);
      if (count < leadCount || (count === leadCount && (h < leadHash || (h === leadHash && c.id < lead.id)))) {
        lead = c;
        leadCount = count;
        leadHash = h;
      }
    }
    leadCounts.set(lead.id, (leadCounts.get(lead.id) ?? 0) + 1);

    const shuffleSeed = `${seed}|${topic.id}`;
    const others = [
      ...seededShuffle(
        active.filter((c) => c.id !== lead.id),
        shuffleSeed,
      ),
      ...seededShuffle(
        withdrawn.filter((c) => c.id !== lead.id),
        shuffleSeed,
      ),
    ];

    const slides: FeedSlide[] = [lead, ...others].map((c) => ({ candidate: c, position: positions.get(c.id)! }));

    const missing = showEmpty
      ? candidates
          .filter((c) => !positions.has(c.id) && c.status !== 'withdrawn')
          .sort(compareByName)
      : [];

    feed.push({ topic, theme, slides, missing, leadCandidateId: lead.id });
  }

  return feed;
}
