/**
 * Fusion du contenu publié avec les ajouts personnels (UserClip) de
 * l'utilisateur, stockés sur l'appareil. Fonction pure : le contenu d'entrée
 * n'est jamais muté (partage structurel des parties non touchées).
 */
import type { Clip, Content, Position, Topic, UserClip } from '../types/content';
import { hashString } from '../neutrality/random';

export const USER_ID_PREFIX = 'user-';
export const USER_TOPIC_PREFIX = 'user-topic-';
export const DEFAULT_USER_STANCE = 'Position non résumée (ajout personnel).';

/** true si le clip provient d'un ajout personnel (id préfixé "user-"). */
export function isUserClip(clip: Clip): boolean {
  return typeof clip?.id === 'string' && clip.id.startsWith(USER_ID_PREFIX);
}

/** Id stable d'une question créée par l'utilisateur (hash de l'intitulé normalisé). */
export function userTopicId(question: string): string {
  const normalized = question.trim().replace(/\s+/g, ' ').toLowerCase();
  return USER_TOPIC_PREFIX + hashString(normalized).toString(36);
}

function maxDate(a: string, b: string): string {
  return b > a ? b : a;
}

/**
 * Règles :
 *  - candidat inconnu → ajout ignoré ;
 *  - question existante + position existante → clip ajouté en tête ;
 *  - question existante sans position du candidat → nouvelle Position
 *    (stance fournie, sinon DEFAULT_USER_STANCE) ;
 *  - newTopic (ou topicId inconnu avec newTopic) → nouvelle question
 *    "user-topic-<hash>" dans le thème indiqué (thème inconnu → ignoré) ;
 *  - updatedAt des questions touchées recalculé (date la plus récente).
 * Les ajouts sont appliqués du plus ancien au plus récent (createdAt), de
 * sorte que le plus récent se retrouve en tête de sa position.
 */
export function mergeUserClips(content: Content, userClips: UserClip[]): Content {
  if (!userClips || userClips.length === 0) return content;

  const candidateIds = new Set(content.candidates.map((c) => c.id));
  const themeIds = new Set(content.themes.map((t) => t.id));
  const existingClipIds = new Set<string>();
  for (const t of content.topics) for (const p of t.positions) for (const c of p.clips) existingClipIds.add(c.id);

  // Copies de travail : topics touchés clonés à la demande.
  const topics: Topic[] = content.topics.slice();
  const indexById = new Map<string, number>();
  topics.forEach((t, i) => {
    if (!indexById.has(t.id)) indexById.set(t.id, i);
  });
  const cloned = new Set<number>();

  const getMutableTopic = (index: number): Topic => {
    if (!cloned.has(index)) {
      const t = topics[index];
      topics[index] = { ...t, positions: t.positions.slice() };
      cloned.add(index);
    }
    return topics[index];
  };

  const ordered = userClips
    .map((u, i) => ({ u, i }))
    .sort((a, b) => {
      const ca = a.u.createdAt ?? '';
      const cb = b.u.createdAt ?? '';
      return ca < cb ? -1 : ca > cb ? 1 : a.i - b.i;
    })
    .map(({ u }) => u);

  const seenUserIds = new Set<string>();
  let changed = false;

  for (const uc of ordered) {
    if (!uc || !uc.clip || !candidateIds.has(uc.candidateId)) continue;
    if (seenUserIds.has(uc.id)) continue;
    const clip: Clip = isUserClip(uc.clip) ? uc.clip : { ...uc.clip, id: uc.id };
    if (existingClipIds.has(clip.id)) continue;

    let index = uc.topicId !== undefined ? indexById.get(uc.topicId) : undefined;
    if (index === undefined) {
      if (!uc.newTopic || !uc.newTopic.question?.trim()) continue;
      if (!themeIds.has(uc.newTopic.themeId)) continue;
      const id = userTopicId(uc.newTopic.question);
      index = indexById.get(id);
      if (index === undefined) {
        topics.push({
          id,
          themeId: uc.newTopic.themeId,
          question: uc.newTopic.question.trim(),
          updatedAt: clip.publishedAt,
          positions: [],
        });
        index = topics.length - 1;
        indexById.set(id, index);
        cloned.add(index); // objet neuf, déjà modifiable
      }
    }

    const topic = getMutableTopic(index);
    const pIndex = topic.positions.findIndex((p) => p.candidateId === uc.candidateId);
    if (pIndex >= 0) {
      const p = topic.positions[pIndex];
      const updated: Position = { ...p, clips: [clip, ...p.clips] };
      topic.positions[pIndex] = updated;
    } else {
      topic.positions.push({
        candidateId: uc.candidateId,
        stance: uc.stance?.trim() || DEFAULT_USER_STANCE,
        clips: [clip],
      });
    }
    topic.updatedAt = topic.positions
      .flatMap((p) => p.clips.map((c) => c.publishedAt))
      .reduce(maxDate, topic.updatedAt ?? '');

    seenUserIds.add(uc.id);
    existingClipIds.add(clip.id);
    changed = true;
  }

  if (!changed) return content;
  return { ...content, topics };
}
