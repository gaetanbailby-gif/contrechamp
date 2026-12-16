import type { RatingEntry } from '../../types/content';
import { COMPASS_SHRINK, computeCompass, MIN_COMPASS_RATINGS } from '../compass';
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

function r(
  topicId: string,
  candidateId: string,
  value: RatingEntry['value'],
  blind = false,
  at = '2026-12-16T10:00:00Z',
): RatingEntry {
  return { topicId, candidateId, value, blind, at };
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

  it('counts ratings; only candidates with enough ratings are ranked, the others follow alphabetically', () => {
    const out = computeCompass(content, ratings);
    // a : 3 avis (classé) ; b : 2, c : 1, d : 0 (pas assez d'avis → ordre alphabétique).
    expect(out.map((e) => e.candidate.id)).toEqual(['a', 'b', 'c', 'd']);
    const a = out.find((e) => e.candidate.id === 'a')!;
    expect(a).toMatchObject({ agree: 2, neutral: 0, disagree: 1, total: 3, sufficient: true });
    expect(a.score).toBeCloseTo(1 / 3);
    expect(a.rankScore).toBeCloseTo(1 / (3 + COMPASS_SHRINK));
    expect(out.filter((e) => e.sufficient).map((e) => e.candidate.id)).toEqual(['a']);
    expect(out.find((e) => e.candidate.id === 'c')).toMatchObject({ sufficient: false, rankScore: null });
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

  it('a single rating never outranks a candidate rated many times (shrunk ranking)', () => {
    const topics = Array.from({ length: 20 }, (_, i) => makeTopic(`t${i}`, 'sante', ['x', 'y', 'z']));
    const big = makeContent({
      candidates: [makeCandidate('x', 'declared', 'Xavier X'), makeCandidate('y', 'declared', 'Yves Y'), makeCandidate('z', 'declared', 'Zoé Z')],
      themes: [{ id: 'sante', label: 'Santé' }],
      topics,
    });
    const rs: RatingEntry[] = [r('t0', 'x', 'agree')];
    // y : 18 d'accord, 2 pas d'accord (+80 sur 20 avis).
    for (let i = 0; i < 20; i++) rs.push(r(`t${i}`, 'y', i < 18 ? 'agree' : 'disagree'));
    // z : 3 d'accord sur 3 (+100, mais seulement 3 avis).
    for (let i = 0; i < 3; i++) rs.push(r(`t${i}`, 'z', 'agree'));
    const out = computeCompass(big, rs);
    expect(out.map((e) => e.candidate.id)).toEqual(['y', 'z', 'x']);
    expect(out[0]).toMatchObject({ total: 20, sufficient: true });
    expect(out[0].score).toBeCloseTo(0.8);
    expect(out[1]).toMatchObject({ total: 3, score: 1, sufficient: true });
    expect(out[2]).toMatchObject({ total: 1, score: 1, sufficient: false, rankScore: null });
    expect(MIN_COMPASS_RATINGS).toBe(3);
  });

  it('feed and blind ratings of the same pair: blind mode uses the blind one, all mode the most recent', () => {
    const rs = [
      r('t1', 'a', 'disagree', true, '2026-12-16T10:00:00Z'),
      r('t1', 'a', 'agree', false, '2026-12-16T11:00:00Z'),
      r('t2', 'a', 'agree', false, '2026-12-16T12:00:00Z'),
      r('t2', 'a', 'neutral', true, '2026-12-16T09:00:00Z'),
    ];
    const all = computeCompass(content, rs).find((e) => e.candidate.id === 'a')!;
    expect(all).toMatchObject({ agree: 2, neutral: 0, disagree: 0, total: 2 });
    const blind = computeCompass(content, rs, { blindOnly: true }).find((e) => e.candidate.id === 'a')!;
    expect(blind).toMatchObject({ agree: 0, neutral: 1, disagree: 1, total: 2 });
  });

  it('returns null scores for everyone without ratings', () => {
    const out = computeCompass(content, []);
    expect(out.every((e) => e.score === null)).toBe(true);
    expect(out.map((e) => e.candidate.name)).toEqual(['Alice A', 'Bruno B', 'Chloé C', 'Denis D']);
  });
});
