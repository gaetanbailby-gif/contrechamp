import type { UserClip } from '../../types/content';
import { makeCandidate, makeClip, makeContent, makeTopic } from '../../neutrality/__tests__/factory';
import { DEFAULT_USER_STANCE, isUserClip, mergeUserClips, userTopicId } from '../merge';

function content() {
  return makeContent({
    candidates: [makeCandidate('a'), makeCandidate('b')],
    themes: [{ id: 'sante', label: 'Santé' }],
    topics: [makeTopic('t1', 'sante', ['a'], '2026-11-01')],
  });
}

function uc(id: string, extra: Partial<UserClip>): UserClip {
  return {
    id,
    candidateId: 'a',
    clip: makeClip(id, { platform: 'youtube', videoId: 'dQw4w9WgXcQ', publishedAt: '2026-12-15' }),
    createdAt: '2026-12-16T10:00:00Z',
    ...extra,
  };
}

describe('isUserClip', () => {
  it('detects the user- prefix', () => {
    expect(isUserClip(makeClip('user-1'))).toBe(true);
    expect(isUserClip(makeClip('c1'))).toBe(false);
  });
});

describe('mergeUserClips', () => {
  it('returns the same object when there is nothing to merge', () => {
    const c = content();
    expect(mergeUserClips(c, [])).toBe(c);
    expect(mergeUserClips(c, [uc('user-x', { candidateId: 'ghost', topicId: 't1' })])).toBe(c);
  });

  it('prepends the clip to an existing position', () => {
    const c = content();
    const snapshot = JSON.stringify(c);
    const out = mergeUserClips(c, [uc('user-1', { topicId: 't1' })]);
    const pos = out.topics[0].positions.find((p) => p.candidateId === 'a')!;
    expect(pos.clips.map((x) => x.id)).toEqual(['user-1', 't1-a-0']);
    expect(out.topics[0].updatedAt).toBe('2026-12-15');
    expect(JSON.stringify(c)).toBe(snapshot); // pas de mutation
  });

  it('creates a position on an existing topic (stance or fallback)', () => {
    const out = mergeUserClips(content(), [
      uc('user-1', { candidateId: 'b', topicId: 't1', stance: ' Il propose X. ' }),
    ]);
    const pos = out.topics[0].positions.find((p) => p.candidateId === 'b')!;
    expect(pos.stance).toBe('Il propose X.');
    expect(pos.clips.map((x) => x.id)).toEqual(['user-1']);

    const out2 = mergeUserClips(content(), [uc('user-2', { candidateId: 'b', topicId: 't1' })]);
    expect(out2.topics[0].positions.find((p) => p.candidateId === 'b')!.stance).toBe(DEFAULT_USER_STANCE);
  });

  it('creates a new topic with a stable id', () => {
    const question = 'Faut-il une nouvelle mesure ?';
    const out = mergeUserClips(content(), [uc('user-1', { newTopic: { question, themeId: 'sante' }, stance: 'Oui.' })]);
    expect(out.topics).toHaveLength(2);
    const t = out.topics[1];
    expect(t.id).toBe(userTopicId(question));
    expect(t.id).toMatch(/^user-topic-[a-z0-9]+$/);
    expect(t).toMatchObject({ themeId: 'sante', question, updatedAt: '2026-12-15' });
    expect(t.positions).toEqual([{ candidateId: 'a', stance: 'Oui.', clips: [expect.objectContaining({ id: 'user-1' })] }]);
    // Id stable : même question → même id.
    expect(userTopicId(`  ${question} `)).toBe(t.id);
  });

  it('groups several user clips under the same new topic, newest first', () => {
    const newTopic = { question: 'Question perso ?', themeId: 'sante' };
    const out = mergeUserClips(content(), [
      uc('user-new', { newTopic, createdAt: '2026-12-16T12:00:00Z' }),
      uc('user-old', { newTopic, createdAt: '2026-12-16T09:00:00Z' }),
      uc('user-b', { newTopic, candidateId: 'b', createdAt: '2026-12-16T10:00:00Z' }),
    ]);
    expect(out.topics).toHaveLength(2);
    const t = out.topics[1];
    expect(t.positions.map((p) => p.candidateId)).toEqual(['a', 'b']);
    expect(t.positions[0].clips.map((x) => x.id)).toEqual(['user-new', 'user-old']);
  });

  it('keeps a clip added to a user-created question when the clip that created it is deleted', () => {
    // Second ajout sur une question créée par un ajout personnel : AddClipScreen enregistre
    // topicId ET newTopic, pour pouvoir recréer la question.
    const question = 'Faut-il tester la fusion ?';
    const id = userTopicId(question);
    const second = uc('user-2', { candidateId: 'b', topicId: id, newTopic: { question, themeId: 'sante' }, stance: 'Position b.' });
    const merged = mergeUserClips(content(), [second]);
    const topic = merged.topics.find((t) => t.id === id);
    expect(topic?.question).toBe(question);
    expect(topic?.positions.map((p) => p.candidateId)).toEqual(['b']);
  });

  it('skips unknown candidates and unknown themes', () => {
    const c = content();
    const out = mergeUserClips(c, [
      uc('user-1', { candidateId: 'ghost', topicId: 't1' }),
      uc('user-2', { newTopic: { question: 'Q ?', themeId: 'inconnu' } }),
      uc('user-3', { topicId: 'missing-topic' }),
    ]);
    expect(out).toBe(c);
  });

  it('assigns the user id to a clip whose id lacks the prefix', () => {
    const u = uc('user-9', { topicId: 't1' });
    u.clip = { ...u.clip, id: 'c-raw' };
    const out = mergeUserClips(content(), [u]);
    expect(out.topics[0].positions[0].clips[0].id).toBe('user-9');
  });
});
