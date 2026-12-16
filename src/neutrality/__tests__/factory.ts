/// <reference types="jest" />
/**
 * Fabriques de contenu pour les tests (fichier placé dans __tests__ : il
 * contient donc aussi un test de cohérence minimal).
 */
import type { Candidate, CandidateStatus, Clip, Content, Position, Theme, Topic } from '../../types/content';

export function makeClip(id: string, extra: Partial<Clip> = {}): Clip {
  return {
    id,
    platform: 'text',
    url: `https://example.org/${id}`,
    text: `Texte ${id}`,
    sourceTitle: 'Titre',
    sourceName: 'Source',
    sourceType: 'program',
    publishedAt: '2026-12-01',
    summary: `Résumé ${id}`,
    verified: true,
    durationSec: 30,
    ...extra,
  };
}

export function makeCandidate(id: string, status: CandidateStatus = 'declared', name?: string): Candidate {
  return { id, name: name ?? `Nom ${id}`, party: `Parti ${id}`, partyShort: id.toUpperCase().slice(0, 3), status };
}

export function makePosition(candidateId: string, topicId: string, clipCount = 1, extra: Partial<Clip> = {}): Position {
  return {
    candidateId,
    stance: `Position de ${candidateId} sur ${topicId}.`,
    clips: Array.from({ length: clipCount }, (_, i) => makeClip(`${topicId}-${candidateId}-${i}`, extra)),
  };
}

export function makeTopic(id: string, themeId: string, candidateIds: string[], updatedAt = '2026-12-01'): Topic {
  return {
    id,
    themeId,
    question: `Question ${id} ?`,
    updatedAt,
    positions: candidateIds.map((c) => makePosition(c, id)),
  };
}

export function makeContent(parts: { candidates: Candidate[]; themes?: Theme[]; topics: Topic[] }): Content {
  return {
    meta: { schemaVersion: 1, generatedAt: '2026-12-16', demo: true, title: 'Test' },
    candidates: parts.candidates,
    themes: parts.themes ?? [{ id: 'theme-a', label: 'Alpha' }],
    topics: parts.topics,
  };
}

/** N candidats couvrant chacun T questions (couverture complète). */
export function fullCoverage(n: number, t: number): Content {
  const candidates = Array.from({ length: n }, (_, i) => makeCandidate(`cand-${i}`));
  const themes: Theme[] = [
    { id: 'theme-a', label: 'Alpha' },
    { id: 'theme-b', label: 'Bêta' },
    { id: 'theme-c', label: 'Gamma' },
  ];
  const topics = Array.from({ length: t }, (_, i) =>
    makeTopic(
      `topic-${i}`,
      themes[i % 3].id,
      candidates.map((c) => c.id),
      `2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`,
    ),
  );
  return makeContent({ candidates, themes, topics });
}

describe('factory', () => {
  it('builds consistent content', () => {
    const c = fullCoverage(3, 5);
    expect(c.candidates).toHaveLength(3);
    expect(c.topics).toHaveLength(5);
    expect(c.topics[0].positions).toHaveLength(3);
  });
});
