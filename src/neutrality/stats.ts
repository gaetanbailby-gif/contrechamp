/**
 * computeBalance — rapport de transparence (écran « Transparence »).
 *
 * Mesure, par candidat : couverture des questions, nombre et durée des
 * extraits, nombre de fois « en tête » dans le fil fourni. Signale les
 * déséquilibres par des phrases factuelles et neutres (jamais de jugement).
 *
 * Tout est calculé sur les questions PRÉSENTES dans le fil fourni (donc avec
 * le même filtre de thèmes que l'écran du fil), pour que les chiffres
 * décrivent exactement ce que l'utilisateur voit. Les candidats retirés
 * (status 'withdrawn') restent listés mais n'entrent ni dans l'écart « en
 * tête » ni dans les avertissements.
 */
import type { Candidate, Clip, Content } from '../types/content';
import { formatDuration } from '../lib/format';
import { eligiblePositions, uniqueCandidates, type FeedTopic } from './feed';

export interface CandidateStats {
  candidate: Candidate;
  /** Nb de Topics où il/elle a une Position (avec au moins un clip). */
  topicsCovered: number;
  clipCount: number;
  /** Somme des durées (durationSec, sinon end - start, sinon 0). */
  totalSeconds: number;
  /** Nb de fois en tête dans le feed fourni. */
  leadCount: number;
  /** 0..1 */
  shareOfLeads: number;
  /** 0..1 */
  shareOfSeconds: number;
}

export interface BalanceReport {
  /** Ordre alphabétique du nom (fr). */
  perCandidate: CandidateStats[];
  /** Nb de questions du fil fourni (ayant au moins une Position illustrée d'un candidat connu). */
  topicCount: number;
  /** max(leadCount) - min(leadCount) parmi les candidats NON retirés ayant ≥ 1 position. */
  leadSpread: number;
  /** Phrases en français, neutres. */
  warnings: string[];
}

/** Durée d'un clip en secondes : durationSec, sinon end - start, sinon 0. */
export function clipSeconds(clip: Clip): number {
  if (typeof clip.durationSec === 'number' && Number.isFinite(clip.durationSec) && clip.durationSec > 0) {
    return clip.durationSec;
  }
  if (typeof clip.start === 'number' && typeof clip.end === 'number' && clip.end > clip.start) {
    return clip.end - clip.start;
  }
  return 0;
}

function questions(n: number): string {
  return n <= 1 ? `${n} question` : `${n} questions`;
}

export function computeBalance(content: Content, feed: FeedTopic[]): BalanceReport {
  const candidates = uniqueCandidates(content);
  const knownIds = new Set(candidates.map((c) => c.id));

  const covered = new Map<string, number>();
  const clipCount = new Map<string, number>();
  const seconds = new Map<string, number>();
  const leads = new Map<string, number>();
  let topicCount = 0;

  // Questions du fil fourni (dédoublonnées) : mêmes questions que l'écran du fil.
  const seenTopicIds = new Set<string>();
  for (const ft of feed) {
    const topic = ft?.topic;
    if (!topic || seenTopicIds.has(topic.id)) continue;
    seenTopicIds.add(topic.id);
    const positions = eligiblePositions(topic, knownIds);
    if (positions.size === 0) continue;
    topicCount++;
    for (const [candidateId, position] of positions) {
      covered.set(candidateId, (covered.get(candidateId) ?? 0) + 1);
      clipCount.set(candidateId, (clipCount.get(candidateId) ?? 0) + position.clips.length);
      let s = 0;
      for (const clip of position.clips) s += clipSeconds(clip);
      seconds.set(candidateId, (seconds.get(candidateId) ?? 0) + s);
    }
  }

  let totalLeads = 0;
  for (const ft of feed) {
    if (!knownIds.has(ft.leadCandidateId)) continue;
    leads.set(ft.leadCandidateId, (leads.get(ft.leadCandidateId) ?? 0) + 1);
    totalLeads++;
  }
  let totalSeconds = 0;
  for (const v of seconds.values()) totalSeconds += v;

  const perCandidate: CandidateStats[] = candidates
    .map((candidate) => {
      const leadCount = leads.get(candidate.id) ?? 0;
      const secs = seconds.get(candidate.id) ?? 0;
      return {
        candidate,
        topicsCovered: covered.get(candidate.id) ?? 0,
        clipCount: clipCount.get(candidate.id) ?? 0,
        totalSeconds: secs,
        leadCount,
        shareOfLeads: totalLeads > 0 ? leadCount / totalLeads : 0,
        shareOfSeconds: totalSeconds > 0 ? secs / totalSeconds : 0,
      };
    })
    .sort((a, b) => a.candidate.name.localeCompare(b.candidate.name, 'fr') || (a.candidate.id < b.candidate.id ? -1 : 1));

  const present = perCandidate.filter((s) => s.topicsCovered > 0 && s.candidate.status !== 'withdrawn');
  let leadSpread = 0;
  let minLead = 0;
  let maxLead = 0;
  if (present.length > 0) {
    minLead = Math.min(...present.map((s) => s.leadCount));
    maxLead = Math.max(...present.map((s) => s.leadCount));
    leadSpread = maxLead - minLead;
  }

  const warnings: string[] = [];

  // 1. Couverture < 50 % des questions (candidats retirés exclus).
  if (topicCount > 0) {
    for (const s of perCandidate) {
      if (s.candidate.status === 'withdrawn') continue;
      if (s.topicsCovered === 0) {
        warnings.push(
          `Aucune intervention de ${s.candidate.name} n'a été trouvée dans les sources analysées (${questions(topicCount)}).`,
        );
      } else if (s.topicsCovered * 2 < topicCount) {
        warnings.push(`${s.candidate.name} est présent(e) sur ${s.topicsCovered} ${s.topicsCovered <= 1 ? 'question' : 'questions'} sur ${topicCount}.`);
      }
    }
  }

  // 2. Répartition « en tête » éloignée de l'uniforme. Avec une couverture
  //    complète, l'équilibrage garantit un écart ≤ 1 : un écart plus grand
  //    vient d'une couverture inégale des questions.
  const presentLeads = present.reduce((n, s) => n + s.leadCount, 0);
  if (present.length > 1 && presentLeads > 0) {
    const expected = presentLeads / present.length;
    if (leadSpread >= 2 && leadSpread >= expected / 2) {
      warnings.push(
        `Le nombre de questions ouvertes en tête varie de ${minLead} à ${maxLead} selon les candidats, ` +
          `car tous ne sont pas présents sur les mêmes questions.`,
      );
    }
  }

  // 3. Durée totale d'extraits : rapport supérieur à 2 entre deux candidats.
  const withSeconds = present.filter((s) => s.totalSeconds > 0);
  if (withSeconds.length > 1) {
    let max = withSeconds[0];
    let min = withSeconds[0];
    for (const s of withSeconds) {
      if (s.totalSeconds > max.totalSeconds) max = s;
      if (s.totalSeconds < min.totalSeconds) min = s;
    }
    if (max.totalSeconds > 2 * min.totalSeconds) {
      warnings.push(
        `La durée totale des extraits de ${max.candidate.name} (${formatDuration(max.totalSeconds)}) ` +
          `est plus de deux fois supérieure à celle de ${min.candidate.name} (${formatDuration(min.totalSeconds)}).`,
      );
    }
  }

  return { perCandidate, topicCount, leadSpread, warnings };
}
