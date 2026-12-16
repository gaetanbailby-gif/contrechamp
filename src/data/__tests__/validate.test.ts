/// <reference types="jest" />
import demoJson from '../../../assets/data/demo.json';
import { validateContent, validateUserClip } from '../validate';

function base(): any {
  return {
    meta: { schemaVersion: 1, generatedAt: '2026-12-16', demo: false, title: 'Test' },
    candidates: [
      { id: 'alice', name: 'Alice', party: 'Parti A', partyShort: 'PA', status: 'declared' },
      { id: 'bruno', name: 'Bruno', party: 'Parti B', partyShort: 'PB', status: 'official' },
    ],
    themes: [{ id: 'retraites', label: 'Retraites' }],
    topics: [
      {
        id: 'age',
        themeId: 'retraites',
        question: 'Quel âge ?',
        updatedAt: '2026-12-10',
        positions: [
          { candidateId: 'alice', stance: '62 ans.', clips: [clip('c1')] },
          { candidateId: 'bruno', stance: '64 ans.', clips: [clip('c2', { platform: 'youtube', videoId: 'dQw4w9WgXcQ', start: 10, end: 70 })] },
        ],
      },
    ],
  };
}

function clip(id: string, extra: Record<string, unknown> = {}): any {
  return {
    id,
    platform: 'text',
    url: `https://example.org/${id}`,
    text: 'Citation',
    sourceTitle: 'Titre',
    sourceName: 'Source',
    sourceType: 'program',
    publishedAt: '2026-12-10',
    summary: 'Résumé.',
    verified: true,
    ...extra,
  };
}

describe('validateContent', () => {
  it('accepts the bundled demo file without errors', () => {
    const { content, errors } = validateContent(demoJson);
    expect(errors).toEqual([]);
    expect(content).not.toBeNull();
    expect(content!.meta.demo).toBe(true);
    expect(content!.topics.length).toBeGreaterThan(0);
    // Aucune entrée écartée.
    const raw = demoJson as any;
    expect(content!.candidates).toHaveLength(raw.candidates.length);
    expect(content!.topics).toHaveLength(raw.topics.length);
  });

  it('accepts a valid file unchanged (unknown properties stripped)', () => {
    const raw = base();
    raw.topics[0].extra = 'x';
    const { content, errors } = validateContent(raw);
    expect(errors).toEqual([]);
    delete raw.topics[0].extra;
    expect(content).toEqual(raw);
  });

  it('returns null for unusable roots or wrong schema version', () => {
    expect(validateContent(null).content).toBeNull();
    expect(validateContent('x').content).toBeNull();
    expect(validateContent([]).content).toBeNull();
    expect(validateContent({}).content).toBeNull();
    const v2 = base();
    v2.meta.schemaVersion = 2;
    const res = validateContent(v2);
    expect(res.content).toBeNull();
    expect(res.errors[0]).toMatch(/Version/);
    const noTopics = base();
    delete noTopics.topics;
    expect(validateContent(noTopics).content).toBeNull();
  });

  it.each([
    ['missing summary', { summary: '' }],
    ['http url', { url: 'http://example.org' }],
    ['unknown platform', { platform: 'vimeo' }],
    ['youtube without videoId', { platform: 'youtube' }],
    ['video without mediaUrl', { platform: 'video' }],
    ['text without text', { text: undefined }],
    ['bad date', { publishedAt: '10/12/2026' }],
    ['end before start', { start: 50, end: 20 }],
    ['negative start', { start: -1 }],
    ['zero duration', { durationSec: 0 }],
    ['verified not boolean', { verified: 'yes' }],
    ['bad sourceType', { sourceType: 'blog' }],
  ])('drops an invalid clip (%s) but keeps the rest', (_label, extra) => {
    const raw = base();
    raw.topics[0].positions[0].clips.push(clip('bad', extra));
    const { content, errors } = validateContent(raw);
    expect(content!.topics[0].positions[0].clips.map((c) => c.id)).toEqual(['c1']);
    expect(errors.length).toBe(1);
  });

  it('ignores malformed optional clip fields without dropping the clip', () => {
    const raw = base();
    raw.topics[0].positions[0].clips[0].aspect = '3:2';
    raw.topics[0].positions[0].clips[0].thumbnail = 'http://x';
    const { content } = validateContent(raw);
    const c = content!.topics[0].positions[0].clips[0];
    expect(c.aspect).toBeUndefined();
    expect(c.thumbnail).toBeUndefined();
  });

  it('drops positions without valid clips, with unknown candidates, or duplicated', () => {
    const raw = base();
    raw.topics[0].positions.push({ candidateId: 'ghost', stance: 'x', clips: [clip('g1')] });
    raw.topics[0].positions.push({ candidateId: 'alice', stance: 'dup', clips: [clip('d1')] });
    raw.topics[0].positions[1].clips = [clip('bad', { url: 'nope' })];
    const { content, errors } = validateContent(raw);
    expect(content!.topics[0].positions.map((p) => p.candidateId)).toEqual(['alice']);
    expect(errors.length).toBeGreaterThanOrEqual(3);
  });

  it('drops topics with an unknown theme or without positions left', () => {
    const raw = base();
    raw.topics.push({ ...base().topics[0], id: 'other-theme', themeId: 'inconnu', positions: [] });
    raw.topics.push({
      id: 'empty',
      themeId: 'retraites',
      question: 'Vide ?',
      updatedAt: '2026-12-01',
      positions: [{ candidateId: 'ghost', stance: 'x', clips: [clip('z1')] }],
    });
    const { content } = validateContent(raw);
    expect(content!.topics.map((t) => t.id)).toEqual(['age']);
  });

  it('drops invalid candidates and themes and dedupes ids (first kept)', () => {
    const raw = base();
    raw.candidates.push({ id: 'Bad Id', name: 'X', party: 'P', partyShort: 'P', status: 'declared' });
    raw.candidates.push({ id: 'carl', name: 'Carl', party: 'P', partyShort: 'P', status: 'retired' });
    raw.candidates.push({ id: 'alice', name: 'Alice bis', party: 'P', partyShort: 'P', status: 'declared' });
    raw.themes.push({ id: 'retraites', label: 'Doublon' }, { id: 'x', label: '' });
    raw.topics.push({ ...base().topics[0], question: 'Doublon ?' });
    raw.topics[0].positions[1].clips.push(clip('c1'));
    const { content, errors } = validateContent(raw);
    expect(content!.candidates.map((c) => c.name)).toEqual(['Alice', 'Bruno']);
    expect(content!.themes).toEqual([{ id: 'retraites', label: 'Retraites' }]);
    expect(content!.topics).toHaveLength(1);
    expect(content!.topics[0].question).toBe('Quel âge ?');
    expect(content!.topics[0].positions[1].clips.map((c) => c.id)).toEqual(['c2']);
    expect(errors.length).toBeGreaterThanOrEqual(6);
  });

  it('recomputes an invalid updatedAt from clips and tolerates meta gaps', () => {
    const raw = base();
    raw.topics[0].updatedAt = 'hier';
    delete raw.meta.title;
    const { content, errors } = validateContent(raw);
    expect(content!.topics[0].updatedAt).toBe('2026-12-10');
    expect(content!.meta.title).toBe('Contrechamp');
    expect(errors.length).toBe(2);
  });
});

describe('validateUserClip', () => {
  const good = {
    id: 'user-abc',
    candidateId: 'alice',
    topicId: 'age',
    clip: clip('user-abc', { platform: 'youtube', videoId: 'dQw4w9WgXcQ' }),
    createdAt: '2026-12-16T10:00:00Z',
  };

  it('accepts a valid user clip', () => {
    expect(validateUserClip(good)).toEqual(good);
  });

  it('accepts a newTopic instead of a topicId', () => {
    const { topicId: _omit, ...rest } = good;
    const u = validateUserClip({ ...rest, newTopic: { question: ' Nouvelle ? ', themeId: 'retraites' }, stance: 'Pour.' });
    expect(u?.newTopic).toEqual({ question: 'Nouvelle ?', themeId: 'retraites' });
    expect(u?.stance).toBe('Pour.');
  });

  it('gives the clip the user id when its id lacks the prefix', () => {
    expect(validateUserClip({ ...good, clip: { ...good.clip, id: 'c9' } })?.clip.id).toBe('user-abc');
  });

  it.each([
    ['not an object', 'x'],
    ['bad id prefix', { ...good, id: 'abc' }],
    ['no candidate', { ...good, candidateId: '' }],
    ['no topic', { ...good, topicId: undefined }],
    ['invalid clip', { ...good, clip: { ...good.clip, url: 'http://x' } }],
  ])('rejects %s', (_l, input) => {
    expect(validateUserClip(input)).toBeNull();
  });
});
