import { formatScore, matchesSearch, normalizeSearch, toggleThemeFilter, isThemeEnabled, isHttpsUrl } from '../helpers';
import { parseMarkdownBlocks } from '../Markdown';
import { validateTimeRange } from '../logic';
import { buildBlindItems, propositionLetter } from '../logic';
import type { Candidate, Topic } from '@/types/content';


describe('helpers', () => {
  it('recherche insensible aux accents', () => {
    expect(normalizeSearch('  Écologie   ÉNERGIE ')).toBe('ecologie energie');
    expect(matchesSearch('Quel âge légal de départ à la retraite ?', 'age depart')).toBe(true);
    expect(matchesSearch('Santé', 'logement')).toBe(false);
  });
  it('formatScore', () => {
    expect(formatScore(0.42)).toBe('+42');
    expect(formatScore(-0.1)).toBe('−10');
    expect(formatScore(0)).toBe('0');
    expect(formatScore(null)).toBe('—');
  });
  it('toggleThemeFilter', () => {
    const all = ['a', 'b', 'c'];
    expect(toggleThemeFilter([], all, 'b', false)).toEqual(['a', 'c']);
    expect(toggleThemeFilter(['a', 'c'], all, 'b', true)).toEqual([]);
    expect(toggleThemeFilter(['a'], all, 'c', true)).toEqual(['a', 'c']);
    expect(isThemeEnabled([], 'x')).toBe(true);
    expect(isThemeEnabled(['a'], 'b')).toBe(false);
  });
  it('isHttpsUrl', () => {
    expect(isHttpsUrl('https://exemple.org/content.json')).toBe(true);
    expect(isHttpsUrl('http://exemple.org')).toBe(false);
    expect(isHttpsUrl('exemple')).toBe(false);
  });
  it('markdown', () => {
    expect(parseMarkdownBlocks('**Titre**\n\n- un\n- deux\n\nTexte')).toEqual([
      { kind: 'p', text: '**Titre**' },
      { kind: 'ul', items: ['un', 'deux'] },
      { kind: 'p', text: 'Texte' },
    ]);
  });
  it('validateTimeRange', () => {
    expect(validateTimeRange('', '')).toEqual({});
    expect(validateTimeRange('1:00', '2:00')).toEqual({ start: 60, end: 120 });
    expect(validateTimeRange('1:00', '1:03').endError).toMatch(/trop court/);
    expect(validateTimeRange('0:00', '10:01').endError).toMatch(/trop long/);
    expect(validateTimeRange('2:00', '1:00').endError).toMatch(/après/);
    expect(validateTimeRange('x', '').startError).toBeDefined();
  });
  it('test à l’aveugle : sélection et ordre déterministes', () => {
    const cands: Candidate[] = ['a', 'b', 'c'].map((id) => ({ id, name: id, party: 'P', partyShort: 'P', status: 'declared' }));
    const clip = { id: 'x', platform: 'text' as const, url: 'https://e.org', sourceTitle: 't', sourceName: 's', sourceType: 'program' as const, publishedAt: '2026-01-01', summary: 's', verified: true, text: 't' };
    const topics: Topic[] = [
      { id: 't1', themeId: 'th', question: 'Q1', updatedAt: '2026-01-01', positions: [{ candidateId: 'a', stance: 'S', clips: [clip] }, { candidateId: 'b', stance: 'S', clips: [clip] }] },
      { id: 't2', themeId: 'th', question: 'Q2', updatedAt: '2026-01-01', positions: [{ candidateId: 'a', stance: 'S', clips: [clip] }] },
    ];
    const items = buildBlindItems(topics, cands, new Map([['th', 'Thème']]), '2026-12-16');
    expect(items.map((i) => i.topic.id)).toEqual(['t1']);
    expect(items[0].propositions).toHaveLength(2);
    expect(buildBlindItems(topics, cands, new Map(), '2026-12-16')).toEqual(buildBlindItems(topics, cands, new Map(), '2026-12-16').map((i) => ({ ...i, themeLabel: '' })));
    expect(propositionLetter(0)).toBe('A');
    expect(propositionLetter(25)).toBe('Z');
    expect(propositionLetter(26)).toBe('AA');
  });
});
