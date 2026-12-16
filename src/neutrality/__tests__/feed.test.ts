/// <reference types="jest" />
import type { Content } from '../../types/content';
import { buildFeed, type FeedTopic } from '../feed';
import { hashString, seededShuffle } from '../random';
import { fullCoverage, makeCandidate, makeContent, makePosition, makeTopic } from './factory';

function leadCounts(feed: FeedTopic[], content: Content): Map<string, number> {
  const m = new Map(content.candidates.map((c) => [c.id, 0]));
  for (const ft of feed) m.set(ft.leadCandidateId, (m.get(ft.leadCandidateId) ?? 0) + 1);
  return m;
}

function spread(counts: Iterable<number>): number {
  const arr = [...counts];
  return Math.max(...arr) - Math.min(...arr);
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    Object.values(o).forEach(deepFreeze);
    Object.freeze(o);
  }
  return o;
}

const themes = [
  { id: 'sante', label: 'Santé' },
  { id: 'ecologie', label: 'Écologie' },
  { id: 'agriculture', label: 'Agriculture' },
];

describe('buildFeed — topic order', () => {
  const candidates = [makeCandidate('a'), makeCandidate('b')];
  const content = makeContent({
    candidates,
    themes,
    topics: [
      makeTopic('t1', 'sante', ['a'], '2026-11-01'),
      makeTopic('t2', 'ecologie', ['b'], '2026-12-05'),
      makeTopic('t3', 'agriculture', ['a', 'b'], '2026-10-01'),
      makeTopic('t0', 'sante', ['a', 'b'], '2026-12-05'),
      makeTopic('t4', 'ecologie', ['a'], '2026-09-01'),
    ],
  });

  it("'recent' sorts by updatedAt desc then id", () => {
    const feed = buildFeed(content, { order: 'recent', seed: 's' });
    expect(feed.map((f) => f.topic.id)).toEqual(['t0', 't2', 't1', 't3', 't4']);
  });

  it("'theme' groups by theme label (fr) then updatedAt desc", () => {
    const feed = buildFeed(content, { order: 'theme', seed: 's' });
    // Agriculture < Écologie < Santé en français.
    expect(feed.map((f) => f.topic.id)).toEqual(['t3', 't2', 't4', 't0', 't1']);
    expect(feed[0].theme?.label).toBe('Agriculture');
  });

  it("'shuffle' uses seededShuffle(topics, seed)", () => {
    const feed = buildFeed(content, { order: 'shuffle', seed: '2026-12-16' });
    const expected = seededShuffle(content.topics, '2026-12-16').map((t) => t.id);
    expect(feed.map((f) => f.topic.id)).toEqual(expected);
    // Même jour → même ordre ; autre jour → en général différent.
    expect(buildFeed(content, { order: 'shuffle', seed: '2026-12-16' }).map((f) => f.topic.id)).toEqual(expected);
  });

  it('applies the theme filter (empty = all)', () => {
    const filtered = buildFeed(content, { order: 'recent', seed: 's', themeFilter: ['ecologie'] });
    expect(filtered.map((f) => f.topic.id)).toEqual(['t2', 't4']);
    expect(buildFeed(content, { order: 'recent', seed: 's', themeFilter: [] })).toHaveLength(5);
  });
});

describe('buildFeed — slides', () => {
  it('shows empty positions by default, hides them when disabled', () => {
    const content = makeContent({
      candidates: [makeCandidate('a'), makeCandidate('b'), makeCandidate('c')],
      topics: [makeTopic('t1', 'theme-a', ['a'])],
    });
    const withEmpty = buildFeed(content, { order: 'recent', seed: 's' });
    expect(withEmpty[0].slides).toHaveLength(3);
    expect(withEmpty[0].slides[0].candidate.id).toBe('a');
    expect(withEmpty[0].slides[0].position).not.toBeNull();
    expect(withEmpty[0].slides.slice(1).every((s) => s.position === null)).toBe(true);

    const without = buildFeed(content, { order: 'recent', seed: 's', showEmptyPositions: false });
    expect(without[0].slides).toHaveLength(1);
  });

  it('excludes withdrawn candidates from empty slides but keeps their positions', () => {
    const content = makeContent({
      candidates: [makeCandidate('a'), makeCandidate('w', 'withdrawn'), makeCandidate('x', 'withdrawn')],
      topics: [makeTopic('t1', 'theme-a', ['a']), makeTopic('t2', 'theme-a', ['w'], '2026-01-01')],
    });
    const feed = buildFeed(content, { order: 'recent', seed: 's' });
    const t1 = feed.find((f) => f.topic.id === 't1')!;
    expect(t1.slides.map((s) => s.candidate.id)).toEqual(['a']);
    const t2 = feed.find((f) => f.topic.id === 't2')!;
    expect(t2.leadCandidateId).toBe('w');
    expect(t2.slides.map((s) => s.candidate.id)).toEqual(['w', 'a']);
  });

  it('ignores positions of unknown candidates and topics without illustrated positions', () => {
    const content = makeContent({
      candidates: [makeCandidate('a'), makeCandidate('b')],
      topics: [
        makeTopic('only-ghost', 'theme-a', ['ghost']),
        { ...makeTopic('no-clips', 'theme-a', ['a']), positions: [{ ...makePosition('a', 'no-clips'), clips: [] }] },
        makeTopic('t1', 'theme-a', ['ghost', 'b']),
      ],
    });
    const feed = buildFeed(content, { order: 'recent', seed: 's' });
    expect(feed.map((f) => f.topic.id)).toEqual(['t1']);
    expect(feed[0].leadCandidateId).toBe('b');
    expect(feed[0].slides.map((s) => s.candidate.id)).toEqual(['b', 'a']);
    expect(feed[0].slides.some((s) => s.candidate.id === 'ghost')).toBe(false);
  });

  it('gives one slide per candidate even with several clips or duplicate positions', () => {
    const topic = makeTopic('t1', 'theme-a', ['a', 'b']);
    topic.positions[0] = makePosition('a', 't1', 3);
    topic.positions.push(makePosition('a', 't1-dup', 2));
    const content = makeContent({ candidates: [makeCandidate('a'), makeCandidate('b')], topics: [topic] });
    const feed = buildFeed(content, { order: 'recent', seed: 's' });
    expect(feed[0].slides).toHaveLength(2);
    const slideA = feed[0].slides.find((s) => s.candidate.id === 'a')!;
    expect(slideA.position?.clips).toHaveLength(3);
  });

  it('orders slides: lead, then others with clip (shuffled), then empty ones (shuffled)', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const content = makeContent({
      candidates: ids.map((id) => makeCandidate(id)),
      topics: [makeTopic('t1', 'theme-a', ['a', 'b', 'c'])],
    });
    const seed = '2026-12-16';
    const [ft] = buildFeed(content, { order: 'recent', seed });
    // Tête : départage par le plus petit hash (tous à 0).
    const expectedLead = ['a', 'b', 'c'].sort(
      (x, y) => hashString(`${seed}|t1|${x}`) - hashString(`${seed}|t1|${y}`),
    )[0];
    expect(ft.leadCandidateId).toBe(expectedLead);
    expect(ft.slides[0].candidate.id).toBe(expectedLead);

    const others = content.candidates.filter((c) => ['a', 'b', 'c'].includes(c.id) && c.id !== expectedLead);
    const empties = content.candidates.filter((c) => ['d', 'e', 'f'].includes(c.id));
    expect(ft.slides.slice(1, 3).map((s) => s.candidate.id)).toEqual(
      seededShuffle(others, `${seed}|t1`).map((c) => c.id),
    );
    expect(ft.slides.slice(3).map((s) => s.candidate.id)).toEqual(
      seededShuffle(empties, `${seed}|t1`).map((c) => c.id),
    );
    expect(ft.slides.slice(1, 3).every((s) => s.position !== null)).toBe(true);
    expect(ft.slides.slice(3).every((s) => s.position === null)).toBe(true);
  });

  it('does not depend on the order of the positions array', () => {
    const c1 = makeContent({
      candidates: ['a', 'b', 'c', 'd'].map((id) => makeCandidate(id)),
      topics: [makeTopic('t1', 'theme-a', ['a', 'b', 'c', 'd'])],
    });
    const c2: Content = { ...c1, topics: [{ ...c1.topics[0], positions: [...c1.topics[0].positions].reverse() }] };
    const ids = (c: Content) => buildFeed(c, { order: 'recent', seed: 'x' })[0].slides.map((s) => s.candidate.id);
    expect(ids(c2)).toEqual(ids(c1));
  });
});

describe('buildFeed — fairness', () => {
  it.each(['2026-12-16', '2026-12-17', '2027-01-01', '2027-04-10', 'abc'])(
    'full coverage 7 x 30: every candidate leads 4 or 5 topics (seed %s)',
    (seed) => {
      const content = fullCoverage(7, 30);
      for (const order of ['recent', 'theme', 'shuffle'] as const) {
        const feed = buildFeed(content, { order, seed });
        const counts = leadCounts(feed, content);
        expect(spread(counts.values())).toBeLessThanOrEqual(1);
        for (const v of counts.values()) expect([4, 5]).toContain(v);
      }
    },
  );

  it('full coverage with a theme filter still keeps spread <= 1', () => {
    const content = fullCoverage(5, 40);
    const feed = buildFeed(content, { order: 'shuffle', seed: 's', themeFilter: ['theme-a', 'theme-c'] });
    expect(spread(leadCounts(feed, content).values())).toBeLessThanOrEqual(1);
  });

  it('partial coverage keeps the spread small', () => {
    // 'big' couvre tout ; 'small1' et 'small2' couvrent la moitié chacun.
    const candidates = [makeCandidate('big'), makeCandidate('small1'), makeCandidate('small2')];
    const topics = Array.from({ length: 12 }, (_, i) =>
      makeTopic(`t${String(i).padStart(2, '0')}`, 'theme-a', i < 6 ? ['big', 'small1'] : ['big', 'small2']),
    );
    const content = makeContent({ candidates, topics });
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
      for (const order of ['recent', 'shuffle'] as const) {
        const counts = leadCounts(buildFeed(content, { order, seed }), content);
        expect([...counts.values()].reduce((x, y) => x + y, 0)).toBe(12);
        expect(spread(counts.values())).toBeLessThanOrEqual(2);
        expect(counts.get('small1')).toBeGreaterThanOrEqual(3);
        expect(counts.get('small2')).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('a candidate present on few topics leads most of them', () => {
    const candidates = ['a', 'b', 'c', 'rare'].map((id) => makeCandidate(id));
    const topics = Array.from({ length: 20 }, (_, i) =>
      makeTopic(`t${String(i).padStart(2, '0')}`, 'theme-a', i % 5 === 0 ? ['a', 'b', 'c', 'rare'] : ['a', 'b', 'c']),
    );
    const content = makeContent({ candidates, topics });
    const counts = leadCounts(buildFeed(content, { order: 'recent', seed: 'z' }), content);
    // Présent sur 4 questions : en tête sur au moins 3 d'entre elles (la 1re peut être perdue au départage).
    expect(counts.get('rare')).toBeGreaterThanOrEqual(3);
    expect(spread(['a', 'b', 'c'].map((id) => counts.get(id)!))).toBeLessThanOrEqual(1);
  });
});

describe('buildFeed — purity', () => {
  it('is deterministic', () => {
    const content = fullCoverage(6, 25);
    const opts = { order: 'shuffle' as const, seed: '2026-12-16' };
    const a = buildFeed(content, opts);
    const b = buildFeed(content, opts);
    expect(a.map((f) => [f.topic.id, f.slides.map((s) => s.candidate.id)])).toEqual(
      b.map((f) => [f.topic.id, f.slides.map((s) => s.candidate.id)]),
    );
  });

  it('never mutates its input', () => {
    const content = deepFreeze(fullCoverage(4, 10));
    const snapshot = JSON.stringify(content);
    expect(() => buildFeed(content, { order: 'theme', seed: 's' })).not.toThrow();
    expect(() => buildFeed(content, { order: 'recent', seed: 's' })).not.toThrow();
    expect(() => buildFeed(content, { order: 'shuffle', seed: 's' })).not.toThrow();
    expect(JSON.stringify(content)).toBe(snapshot);
  });

  it('handles empty content', () => {
    expect(buildFeed(makeContent({ candidates: [], topics: [] }), { order: 'recent', seed: 's' })).toEqual([]);
  });
});
