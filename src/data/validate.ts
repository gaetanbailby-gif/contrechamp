/**
 * Validation runtime TOLÉRANTE du contenu (miroir de shared/content.schema.json).
 *
 * Principe : une entrée invalide est écartée (avec un message dans `errors`),
 * le reste du fichier est conservé. Seule une racine inutilisable ou
 * meta.schemaVersion !== 1 rend `content: null`.
 *
 * Cascade : clip invalide → écarté ; position sans clip restant ou d'un
 * candidat inconnu → écartée ; question au thème inconnu ou sans position
 * restante → écartée. Identifiants dupliqués : le premier est gardé.
 * Les propriétés inconnues sont ignorées (non recopiées).
 */
import {
  CONTENT_SCHEMA_VERSION,
  type AspectRatio,
  type Candidate,
  type CandidateStatus,
  type Clip,
  type Content,
  type ContentMeta,
  type Platform,
  type Position,
  type SourceType,
  type Theme,
  type Topic,
  type UserClip,
} from '../types/content';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T[0-9:.]+(Z|[+-]\d{2}:\d{2})?)?$/;
const PLATFORMS: readonly Platform[] = ['youtube', 'tiktok', 'instagram', 'facebook', 'video', 'text'];
const SOURCE_TYPES: readonly SourceType[] = ['official', 'interview', 'debate', 'speech', 'program', 'other'];
const STATUSES: readonly CandidateStatus[] = ['official', 'declared', 'potential', 'withdrawn'];
const ASPECTS: readonly AspectRatio[] = ['9:16', '16:9', '1:1', '4:5'];
const SOCIAL_KEYS = ['youtube', 'tiktok', 'instagram', 'facebook', 'x'] as const;
const MAX_ERRORS = 200;

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}
function isSlug(v: unknown): v is string {
  return typeof v === 'string' && SLUG.test(v);
}
function isIsoDate(v: unknown): v is string {
  return typeof v === 'string' && ISO_DATE.test(v);
}
function isHttpsUrl(v: unknown): v is string {
  return typeof v === 'string' && /^https:\/\/\S+$/.test(v);
}
function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}
function includes<T extends string>(list: readonly T[], v: unknown): v is T {
  return typeof v === 'string' && (list as readonly string[]).includes(v);
}
function label(v: unknown): string {
  return typeof v === 'string' && v.length > 0 ? `« ${v.slice(0, 60)} »` : '(sans id)';
}

class ErrorSink {
  readonly list: string[] = [];
  private dropped = 0;
  push(msg: string): void {
    if (this.list.length < MAX_ERRORS) this.list.push(msg);
    else this.dropped++;
  }
  finish(): string[] {
    if (this.dropped > 0) this.list.push(`… et ${this.dropped} autre(s) erreur(s).`);
    return this.list;
  }
}

/** Valide un clip ; renvoie null (et la raison) s'il est inutilisable. */
export function validateClip(raw: unknown): { clip: Clip | null; reason?: string } {
  if (!isObj(raw)) return { clip: null, reason: 'pas un objet' };
  if (!isNonEmptyString(raw.id)) return { clip: null, reason: 'id manquant' };
  if (!includes(PLATFORMS, raw.platform)) return { clip: null, reason: 'plateforme inconnue' };
  if (!isHttpsUrl(raw.url)) return { clip: null, reason: 'url invalide (https requis)' };
  if (!isNonEmptyString(raw.sourceTitle)) return { clip: null, reason: 'sourceTitle manquant' };
  if (!isNonEmptyString(raw.sourceName)) return { clip: null, reason: 'sourceName manquant' };
  if (!includes(SOURCE_TYPES, raw.sourceType)) return { clip: null, reason: 'sourceType invalide' };
  if (!isIsoDate(raw.publishedAt)) return { clip: null, reason: 'publishedAt invalide' };
  if (!isNonEmptyString(raw.summary)) return { clip: null, reason: 'résumé manquant' };
  if (typeof raw.verified !== 'boolean') return { clip: null, reason: 'verified manquant' };

  const platform = raw.platform;
  const needsVideoId = platform === 'youtube' || platform === 'tiktok' || platform === 'instagram';
  if (needsVideoId && !isNonEmptyString(raw.videoId)) return { clip: null, reason: 'videoId manquant' };
  if (platform === 'video' && !isHttpsUrl(raw.mediaUrl)) return { clip: null, reason: 'mediaUrl manquant' };
  if (platform === 'text' && typeof raw.text !== 'string') return { clip: null, reason: 'texte manquant' };

  if (raw.start !== undefined && !(isFiniteNumber(raw.start) && raw.start >= 0)) {
    return { clip: null, reason: 'start invalide' };
  }
  if (raw.end !== undefined && !(isFiniteNumber(raw.end) && raw.end > 0)) {
    return { clip: null, reason: 'end invalide' };
  }
  if (isFiniteNumber(raw.start) && isFiniteNumber(raw.end) && raw.end <= raw.start) {
    return { clip: null, reason: 'end doit être supérieur à start' };
  }
  if (raw.durationSec !== undefined && !(isFiniteNumber(raw.durationSec) && raw.durationSec > 0)) {
    return { clip: null, reason: 'durationSec invalide' };
  }

  const clip: Clip = {
    id: raw.id,
    platform,
    url: raw.url,
    sourceTitle: raw.sourceTitle,
    sourceName: raw.sourceName,
    sourceType: raw.sourceType,
    publishedAt: raw.publishedAt,
    summary: raw.summary,
    verified: raw.verified,
  };
  if (isNonEmptyString(raw.videoId)) clip.videoId = raw.videoId;
  if (isHttpsUrl(raw.mediaUrl)) clip.mediaUrl = raw.mediaUrl;
  if (isFiniteNumber(raw.start)) clip.start = raw.start;
  if (isFiniteNumber(raw.end)) clip.end = raw.end;
  if (isFiniteNumber(raw.durationSec)) clip.durationSec = raw.durationSec;
  // Champs facultatifs mal formés : ignorés sans écarter le clip.
  if (includes(ASPECTS, raw.aspect)) clip.aspect = raw.aspect;
  if (isHttpsUrl(raw.thumbnail)) clip.thumbnail = raw.thumbnail;
  if (typeof raw.quote === 'string') clip.quote = raw.quote;
  if (typeof raw.text === 'string') clip.text = raw.text;
  if (typeof raw.lang === 'string') clip.lang = raw.lang;
  return { clip };
}

function validateCandidate(raw: unknown): { candidate: Candidate | null; reason?: string } {
  if (!isObj(raw)) return { candidate: null, reason: 'pas un objet' };
  if (!isSlug(raw.id)) return { candidate: null, reason: 'id invalide' };
  if (!isNonEmptyString(raw.name)) return { candidate: null, reason: 'nom manquant' };
  if (!isNonEmptyString(raw.party)) return { candidate: null, reason: 'parti manquant' };
  if (!isNonEmptyString(raw.partyShort)) return { candidate: null, reason: 'sigle manquant' };
  if (!includes(STATUSES, raw.status)) return { candidate: null, reason: 'statut invalide' };
  const candidate: Candidate = {
    id: raw.id,
    name: raw.name,
    party: raw.party,
    partyShort: raw.partyShort,
    status: raw.status,
  };
  if (isHttpsUrl(raw.website)) candidate.website = raw.website;
  if (isObj(raw.socials)) {
    const socials: NonNullable<Candidate['socials']> = {};
    for (const key of SOCIAL_KEYS) {
      const v = raw.socials[key];
      if (isHttpsUrl(v)) socials[key] = v;
    }
    if (Object.keys(socials).length > 0) candidate.socials = socials;
  }
  return { candidate };
}

function validateMeta(raw: Obj, errors: ErrorSink): ContentMeta {
  const meta: ContentMeta = {
    schemaVersion: CONTENT_SCHEMA_VERSION,
    generatedAt: '',
    demo: false,
    title: 'Contrechamp',
  };
  if (typeof raw.generatedAt === 'string' && raw.generatedAt.length >= 10) meta.generatedAt = raw.generatedAt;
  else errors.push('meta.generatedAt manquant ou invalide.');
  if (typeof raw.demo === 'boolean') meta.demo = raw.demo;
  else errors.push('meta.demo manquant : considéré comme false.');
  if (isNonEmptyString(raw.title)) meta.title = raw.title;
  else errors.push('meta.title manquant.');
  if (typeof raw.methodology === 'string') meta.methodology = raw.methodology;
  if (Array.isArray(raw.notices)) {
    meta.notices = raw.notices.filter((n): n is string => typeof n === 'string');
  }
  return meta;
}

export function validateContent(raw: unknown): { content: Content | null; errors: string[] } {
  const errors = new ErrorSink();
  if (!isObj(raw)) {
    errors.push('Le contenu n’est pas un objet JSON.');
    return { content: null, errors: errors.finish() };
  }
  if (!isObj(raw.meta)) {
    errors.push('meta manquant.');
    return { content: null, errors: errors.finish() };
  }
  if (raw.meta.schemaVersion !== CONTENT_SCHEMA_VERSION) {
    errors.push(
      `Version de format non prise en charge : ${String(raw.meta.schemaVersion)} (attendu : ${CONTENT_SCHEMA_VERSION}).`,
    );
    return { content: null, errors: errors.finish() };
  }
  for (const key of ['candidates', 'themes', 'topics'] as const) {
    if (!Array.isArray(raw[key])) {
      errors.push(`${key} doit être un tableau.`);
      return { content: null, errors: errors.finish() };
    }
  }
  const meta = validateMeta(raw.meta, errors);

  // Candidats
  const candidates: Candidate[] = [];
  const candidateIds = new Set<string>();
  for (const c of raw.candidates as unknown[]) {
    const { candidate, reason } = validateCandidate(c);
    if (!candidate) {
      errors.push(`Candidat ${label(isObj(c) ? c.id : undefined)} écarté : ${reason}.`);
      continue;
    }
    if (candidateIds.has(candidate.id)) {
      errors.push(`Candidat ${label(candidate.id)} en double : seul le premier est gardé.`);
      continue;
    }
    candidateIds.add(candidate.id);
    candidates.push(candidate);
  }

  // Thèmes
  const themes: Theme[] = [];
  const themeIds = new Set<string>();
  for (const t of raw.themes as unknown[]) {
    if (!isObj(t) || !isSlug(t.id) || !isNonEmptyString(t.label)) {
      errors.push(`Thème ${label(isObj(t) ? t.id : undefined)} écarté : id ou libellé invalide.`);
      continue;
    }
    if (themeIds.has(t.id)) {
      errors.push(`Thème ${label(t.id)} en double : seul le premier est gardé.`);
      continue;
    }
    themeIds.add(t.id);
    themes.push({ id: t.id, label: t.label });
  }

  // Questions
  const topics: Topic[] = [];
  const topicIds = new Set<string>();
  const clipIds = new Set<string>();
  for (const t of raw.topics as unknown[]) {
    if (!isObj(t)) {
      errors.push('Question écartée : pas un objet.');
      continue;
    }
    const tLabel = label(t.id);
    if (!isSlug(t.id)) {
      errors.push(`Question ${tLabel} écartée : id invalide.`);
      continue;
    }
    if (topicIds.has(t.id)) {
      errors.push(`Question ${tLabel} en double : seule la première est gardée.`);
      continue;
    }
    if (!isSlug(t.themeId) || !themeIds.has(t.themeId)) {
      errors.push(`Question ${tLabel} écartée : thème inconnu ${label(t.themeId)}.`);
      continue;
    }
    if (!isNonEmptyString(t.question)) {
      errors.push(`Question ${tLabel} écartée : intitulé manquant.`);
      continue;
    }
    if (!Array.isArray(t.positions)) {
      errors.push(`Question ${tLabel} écartée : positions manquantes.`);
      continue;
    }

    const positions: Position[] = [];
    const positionCandidates = new Set<string>();
    for (const p of t.positions as unknown[]) {
      if (!isObj(p)) {
        errors.push(`Question ${tLabel} : position écartée (pas un objet).`);
        continue;
      }
      if (!isSlug(p.candidateId) || !candidateIds.has(p.candidateId)) {
        errors.push(`Question ${tLabel} : position écartée (candidat inconnu ${label(p.candidateId)}).`);
        continue;
      }
      if (positionCandidates.has(p.candidateId)) {
        errors.push(`Question ${tLabel} : position en double pour ${label(p.candidateId)}, seule la première est gardée.`);
        continue;
      }
      if (!isNonEmptyString(p.stance)) {
        errors.push(`Question ${tLabel} : position de ${label(p.candidateId)} écartée (résumé manquant).`);
        continue;
      }
      const clips: Clip[] = [];
      for (const c of Array.isArray(p.clips) ? (p.clips as unknown[]) : []) {
        const { clip, reason } = validateClip(c);
        if (!clip) {
          errors.push(`Clip ${label(isObj(c) ? c.id : undefined)} écarté : ${reason}.`);
          continue;
        }
        if (clipIds.has(clip.id)) {
          errors.push(`Clip ${label(clip.id)} en double : seul le premier est gardé.`);
          continue;
        }
        clipIds.add(clip.id);
        clips.push(clip);
      }
      if (clips.length === 0) {
        errors.push(`Question ${tLabel} : position de ${label(p.candidateId)} écartée (aucun clip valide).`);
        continue;
      }
      positionCandidates.add(p.candidateId);
      positions.push({ candidateId: p.candidateId, stance: p.stance, clips });
    }

    if (positions.length === 0) {
      errors.push(`Question ${tLabel} écartée : aucune position valide.`);
      continue;
    }

    let updatedAt: string;
    if (isIsoDate(t.updatedAt)) {
      updatedAt = t.updatedAt;
    } else {
      updatedAt = positions
        .flatMap((p) => p.clips.map((c) => c.publishedAt))
        .reduce((max, d) => (d > max ? d : max), '');
      errors.push(`Question ${tLabel} : updatedAt invalide, recalculé (${updatedAt}).`);
    }

    const topic: Topic = { id: t.id, themeId: t.themeId, question: t.question, updatedAt, positions };
    if (typeof t.context === 'string') topic.context = t.context;
    if (Array.isArray(t.keywords)) topic.keywords = t.keywords.filter((k): k is string => typeof k === 'string');
    topicIds.add(t.id);
    topics.push(topic);
  }

  return { content: { meta, candidates, themes, topics }, errors: errors.finish() };
}

/**
 * Valide un ajout personnel lu depuis le stockage local. Tolérant : un clip
 * dont l'id ne commence pas par "user-" reçoit l'id de l'ajout.
 */
export function validateUserClip(u: unknown): UserClip | null {
  if (!isObj(u)) return null;
  if (typeof u.id !== 'string' || !u.id.startsWith('user-') || u.id.length <= 'user-'.length) return null;
  if (!isNonEmptyString(u.candidateId)) return null;

  const topicId = isNonEmptyString(u.topicId) ? u.topicId : undefined;
  let newTopic: UserClip['newTopic'];
  if (isObj(u.newTopic) && isNonEmptyString(u.newTopic.question) && isNonEmptyString(u.newTopic.themeId)) {
    newTopic = { question: u.newTopic.question.trim(), themeId: u.newTopic.themeId };
  }
  if (!topicId && !newTopic) return null;

  const rawClip = isObj(u.clip) && !(typeof u.clip.id === 'string' && u.clip.id.startsWith('user-')) ? { ...u.clip, id: u.id } : u.clip;
  const { clip } = validateClip(rawClip);
  if (!clip) return null;

  const out: UserClip = {
    id: u.id,
    candidateId: u.candidateId,
    clip,
    createdAt: typeof u.createdAt === 'string' ? u.createdAt : '',
  };
  if (topicId) out.topicId = topicId;
  if (newTopic) out.newTopic = newTopic;
  if (isNonEmptyString(u.stance)) out.stance = u.stance;
  return out;
}
