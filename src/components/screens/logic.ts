/**
 * Logique pure des écrans secondaires (sans React Native : testable).
 */
import { parseDuration } from '@/lib/format';
import { seededShuffle } from '@/neutrality/random';
import type { Candidate, Position, Topic } from '@/types/content';

import { illustratedPositions } from './helpers';

export const MIN_CLIP_SEC = 5;
export const MAX_CLIP_SEC = 600;

export interface TimeRangeResult {
  start?: number;
  end?: number;
  startError?: string;
  endError?: string;
}

/** Validation des bornes mm:ss (pure, testable). */
export function validateTimeRange(startText: string, endText: string): TimeRangeResult {
  const out: TimeRangeResult = {};
  if (startText.trim() !== '') {
    const s = parseDuration(startText);
    if (s === null) out.startError = 'Format attendu : mm:ss (ex. 1:30).';
    else out.start = s;
  }
  if (endText.trim() !== '') {
    const e = parseDuration(endText);
    if (e === null) out.endError = 'Format attendu : mm:ss (ex. 2:45).';
    else out.end = e;
  }
  if (out.end !== undefined && !out.startError) {
    const s = out.start ?? 0;
    const d = out.end - s;
    if (d <= 0) out.endError = 'La fin doit être après le début.';
    else if (d < MIN_CLIP_SEC) out.endError = `Extrait trop court (${MIN_CLIP_SEC} s minimum).`;
    else if (d > MAX_CLIP_SEC) out.endError = 'Extrait trop long (10 min maximum).';
  }
  return out;
}

export interface BlindItem {
  topic: Topic;
  themeLabel: string;
  propositions: Position[];
}

/** « A », « B »… « Z », puis « AA »… */
export function propositionLetter(index: number): string {
  let n = index;
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

/** Sélection et ordre des questions du test (pur, testable). */
export function buildBlindItems(
  topics: readonly Topic[],
  candidates: readonly Candidate[],
  themeLabels: ReadonlyMap<string, string>,
  seed: string,
): BlindItem[] {
  const known = new Set(candidates.map((c) => c.id));
  const eligible = topics
    .map((topic) => ({ topic, positions: illustratedPositions(topic, known).filter((p) => p.stance?.trim()) }))
    .filter((x) => x.positions.length >= 2);
  return seededShuffle(eligible, seed).map(({ topic, positions }) => ({
    topic,
    themeLabel: themeLabels.get(topic.themeId) ?? '',
    propositions: seededShuffle(positions, seed + topic.id),
  }));
}

