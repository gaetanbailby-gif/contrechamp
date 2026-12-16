import { buildFeed } from '../feed';
import { clipSeconds, computeBalance } from '../stats';
import { fullCoverage, makeCandidate, makeClip, makeContent, makePosition, makeTopic } from './factory';

describe('clipSeconds', () => {
  it('uses durationSec, then end - start, then 0', () => {
    expect(clipSeconds(makeClip('a', { durationSec: 42, start: 0, end: 10 }))).toBe(42);
    expect(clipSeconds(makeClip('b', { durationSec: undefined, start: 10, end: 70 }))).toBe(60);
    expect(clipSeconds(makeClip('c', { durationSec: undefined }))).toBe(0);
  });
});

describe('computeBalance', () => {
  it('reports balanced full coverage without warnings', () => {
    const content = fullCoverage(7, 30);
    const feed = buildFeed(content, { order: 'shuffle', seed: '2026-12-16' });
    const report = computeBalance(content, feed);
    expect(report.topicCount).toBe(30);
    expect(report.leadSpread).toBeLessThanOrEqual(1);
    expect(report.warnings).toEqual([]);
    expect(report.perCandidate).toHaveLength(7);
    for (const s of report.perCandidate) {
      expect(s.topicsCovered).toBe(30);
      expect(s.clipCount).toBe(30);
      expect(s.totalSeconds).toBe(900);
      expect(s.shareOfSeconds).toBeCloseTo(1 / 7);
    }
    const shareSum = report.perCandidate.reduce((acc, s) => acc + s.shareOfLeads, 0);
    expect(shareSum).toBeCloseTo(1);
  });

  it('sorts candidates alphabetically by name (fr)', () => {
    const content = makeContent({
      candidates: [makeCandidate('z', 'declared', 'Zoé Zed'), makeCandidate('e', 'declared', 'Élise Est'), makeCandidate('a', 'declared', 'Anne Abc')],
      topics: [makeTopic('t1', 'theme-a', ['z', 'e', 'a'])],
    });
    const report = computeBalance(content, buildFeed(content, { order: 'recent', seed: 's' }));
    expect(report.perCandidate.map((s) => s.candidate.name)).toEqual(['Anne Abc', 'Élise Est', 'Zoé Zed']);
  });

  it('warns about low coverage, missing candidates, lead spread and duration imbalance', () => {
    const candidates = [
      makeCandidate('a', 'declared', 'Alice A'),
      makeCandidate('b', 'declared', 'Bruno B'),
      makeCandidate('c', 'declared', 'Chloé C'),
      makeCandidate('w', 'withdrawn', 'Wanda W'),
    ];
    const topics = Array.from({ length: 18 }, (_, i) => {
      const ids = i < 4 ? ['a', 'b'] : ['a'];
      return makeTopic(`t${String(i).padStart(2, '0')}`, 'theme-a', ids);
    });
    const content = makeContent({ candidates, topics });
    const feed = buildFeed(content, { order: 'recent', seed: 's' });
    const report = computeBalance(content, feed);

    const b = report.perCandidate.find((s) => s.candidate.id === 'b')!;
    expect(b.topicsCovered).toBe(4);
    expect(report.warnings).toContain('Bruno B est présent(e) sur 4 questions sur 18.');
    expect(report.warnings.some((w) => w.includes('Chloé C') && w.includes('18 questions'))).toBe(true);
    // Les candidats retirés ne déclenchent pas d'avertissement de couverture.
    expect(report.warnings.some((w) => w.includes('Wanda W'))).toBe(false);
    // Écart « en tête » parmi les candidats ayant au moins une position (a et b).
    const a = report.perCandidate.find((s) => s.candidate.id === 'a')!;
    expect(report.leadSpread).toBe(a.leadCount - b.leadCount);
    expect(report.leadSpread).toBeGreaterThanOrEqual(2);
    expect(report.warnings.some((w) => w.startsWith('Le nombre de questions ouvertes en tête'))).toBe(true);
    // Durée : 18 x 30 s pour Alice contre 4 x 30 s pour Bruno.
    expect(report.warnings).toContain(
      'La durée totale des extraits de Alice A (9:00) est plus de deux fois supérieure à celle de Bruno B (2:00).',
    );
  });

  it('counts leads from the provided feed only and handles empty input', () => {
    const content = makeContent({
      candidates: [makeCandidate('a'), makeCandidate('b')],
      topics: [makeTopic('t1', 'theme-a', ['a', 'b'])],
    });
    const report = computeBalance(content, []);
    expect(report.perCandidate.every((s) => s.leadCount === 0 && s.shareOfLeads === 0)).toBe(true);
    expect(report.leadSpread).toBe(0);

    const empty = computeBalance(makeContent({ candidates: [], topics: [] }), []);
    expect(empty).toEqual({ perCandidate: [], topicCount: 0, leadSpread: 0, warnings: [] });
  });

  it('ignores positions of unknown candidates and counts every clip', () => {
    const topic = makeTopic('t1', 'theme-a', ['a', 'ghost']);
    topic.positions[0] = makePosition('a', 't1', 3);
    const content = makeContent({ candidates: [makeCandidate('a')], topics: [topic] });
    const report = computeBalance(content, buildFeed(content, { order: 'recent', seed: 's' }));
    expect(report.perCandidate).toHaveLength(1);
    expect(report.perCandidate[0].clipCount).toBe(3);
    expect(report.perCandidate[0].totalSeconds).toBe(90);
    expect(report.perCandidate[0].leadCount).toBe(1);
    expect(report.perCandidate[0].shareOfLeads).toBe(1);
  });
});

describe('computeBalance — scope and withdrawn candidates', () => {
  it('computes counts over the topics of the provided (theme-filtered) feed only', () => {
    const themes = [
      { id: 'eco', label: 'Écologie' },
      { id: 'sante', label: 'Santé' },
    ];
    const candidates = [makeCandidate('a', 'declared', 'Alice A'), makeCandidate('b', 'declared', 'Bruno B'), makeCandidate('c', 'declared', 'Chloé C')];
    const topics = [
      makeTopic('e1', 'eco', ['a', 'b']),
      makeTopic('e2', 'eco', ['a', 'b']),
      ...Array.from({ length: 6 }, (_, i) => makeTopic(`s${i}`, 'sante', ['a', 'b', 'c'])),
    ];
    const content = makeContent({ candidates, themes, topics });
    const feed = buildFeed(content, { order: 'recent', seed: 's', themeFilter: ['eco'] });
    const report = computeBalance(content, feed);
    expect(report.topicCount).toBe(2);
    const c = report.perCandidate.find((s) => s.candidate.id === 'c')!;
    expect(c.topicsCovered).toBe(0);
    expect(c.leadCount).toBe(0);
    // c n'a aucune question dans ce fil : pas d'écart « en tête » signalé à tort.
    expect(report.leadSpread).toBeLessThanOrEqual(1);
    expect(report.warnings.some((w) => w.startsWith('Le nombre de questions ouvertes en tête'))).toBe(false);
  });

  it('excludes withdrawn candidates from the lead spread', () => {
    const candidates = [makeCandidate('a'), makeCandidate('b'), makeCandidate('w', 'withdrawn')];
    // w n'est présent que sur une question, sans jamais y être en tête.
    const topics = Array.from({ length: 8 }, (_, i) => makeTopic(`t${i}`, 'theme-a', i === 0 ? ['a', 'b', 'w'] : ['a', 'b']));
    const content = makeContent({ candidates, topics });
    const feed = buildFeed(content, { order: 'recent', seed: 's' });
    expect(feed.every((f) => f.leadCandidateId !== 'w')).toBe(true);
    const report = computeBalance(content, feed);
    expect(report.perCandidate.find((s) => s.candidate.id === 'w')!.topicsCovered).toBe(1);
    expect(report.leadSpread).toBeLessThanOrEqual(1);
    expect(report.warnings).toEqual([]);
  });
});
