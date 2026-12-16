/// <reference types="jest" />
import type { RatingEntry } from '../../types/content';
import { computeCompass } from '../compass';
import { makeCandidate, makeContent, makeTopic } from './factory';

const content = makeContent({
  candidates: [
    makeCandidate('a', 'declared', 'Alice A'),
    makeCandidate('b', 'declared', 'Bruno B'),
    makeCandidate('c', 'declared', 'Chloé C'),
    makeCandidate('d', 'declared', 'Denis D'),
  ],
  themes: [
    { id: 'sante', label: 'Santé' },
    { id: 'europe', label: 'Europe' },
  ],
  topics: [
    makeTopic('t1', 'sante', ['a', 'b', 'c']),
    makeTopic('t2', 'sante', ['a', 'b', 'c']),
    makeTopic('t3', 'europe', ['a', 'b', 'c']),
  ],
});

function r(topicId: string, candidateId: string, value: RatingEntry['value'], blind = false): RatingEntry {
  return { topicId, candidateId, value, blind, at: '2026-12-16T10:00:00Z' };
}

describe('computeCompass', () => {
  const ratings: RatingEntry[] = [
    r('t1', 'a', 'agree'),
    r('t2', 'a', 'agree', true),
    r('t3', 'a', 'disagree'),
    r('t1', 'b', 'disagree', true),
    r('t2', 'b', 'neutral'),
    r('t1', 'c', 'agree', true),
    r('t1', 'ghost', 'agree'),
    r('unknown-topic', 'a', 'agree'),
  ];

  it('counts ratings and sorts by score desc, nulls last', () => {
    const out = computeCompass(content, ratings);
    expect(out.map((e) => e.candidate.id)).toEqual(['c', 'a', 'b', 'd']);
    const a = out.find((e) => e.candidate.id === 'a')!;
    expect(a).toMatchObject({ agree: 2, neutral: 0, disagree: 1, total: 3 });
    expect(a.score).toBeCloseTo(1 / 3);
    expect(out.find((e) => e.candidate.id === 'c')!.score).toBe(1);
    expect(out.find((e) => e.candidate.id === 'b')!.score).toBe(-0.5);
    expect(out.find((e) => e.candidate.id === 'd')).toMatchObject({ total: 0, score: null });
  });

  it('ignores ratings for unknown candidates and topics', () => {
    const out = computeCompass(content, ratings);
    expect(out.some((e) => e.candidate.id === 'ghost')).toBe(false);
    expect(out.reduce((acc, e) => acc + e.total, 0)).toBe(6);
  });

  it('filters blind ratings only', () => {
    const out = computeCompass(content, ratings, { blindOnly: true });
    expect(out.find((e) => e.candidate.id === 'a')).toMatchObject({ agree: 1, total: 1, score: 1 });
    expect(out.find((e) => e.candidate.id === 'b')).toMatchObject({ disagree: 1, total: 1, score: -1 });
  });

  it('filters by theme using topic.themeId', () => {
    const out = computeCompass(content, ratings, { themeId: 'europe' });
    expect(out.find((e) => e.candidate.id === 'a')).toMatchObject({ disagree: 1, total: 1, score: -1 });
    expect(out.find((e) => e.candidate.id === 'b')).toMatchObject({ total: 0, score: null });
  });

  it('breaks ties alphabetically and keeps the last rating of a pair', () => {
    const out = computeCompass(content, [r('t1', 'b', 'disagree'), r('t1', 'b', 'agree'), r('t1', 'a', 'agree')]);
    expect(out.map((e) => e.candidate.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(out[1]).toMatchObject({ agree: 1, disagree: 0, total: 1 });
  });

  it('returns null scores for everyone without ratings', () => {
    const out = computeCompass(content, []);
    expect(out.every((e) => e.score === null)).toBe(true);
    expect(out.map((e) => e.candidate.name)).toEqual(['Alice A', 'Bruno B', 'Chloé C', 'Denis D']);
  });
});
