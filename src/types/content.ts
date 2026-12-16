/**
 * Contrechamp — modèle de données du contenu.
 *
 * Ce fichier est LE contrat entre :
 *   - l'app (src/), qui affiche le contenu,
 *   - le moteur de neutralité (src/neutrality/), qui l'ordonne équitablement,
 *   - le pipeline (pipeline/), qui le produit à partir des vidéos publiques.
 *
 * Le JSON Schema équivalent est dans shared/content.schema.json. Toute
 * modification ici DOIT être répercutée là-bas (et inversement).
 *
 * Vocabulaire :
 *   - Theme    : grande thématique (Retraites, Santé, Europe…).
 *   - Topic    : une idée / question précise, formulée de façon neutre
 *                ("Quel âge légal de départ à la retraite ?"). C'est une
 *                "ligne" du fil : on swipe verticalement d'un Topic à l'autre.
 *   - Position : ce qu'un candidat dit sur ce Topic. On swipe horizontalement
 *                d'une Position (candidat) à l'autre.
 *   - Clip     : un extrait vidéo (ou citation texte) qui illustre la Position.
 */

/** Version du format. Incrémenter en cas de changement incompatible. */
export const CONTENT_SCHEMA_VERSION = 1;

export type Platform =
  | 'youtube'
  | 'tiktok'
  | 'instagram'
  | 'facebook'
  /** Fichier vidéo direct (MP4/HLS) hébergé publiquement. */
  | 'video'
  /** Pas de vidéo : citation textuelle sourcée (programme, communiqué…). */
  | 'text';

export type AspectRatio = '9:16' | '16:9' | '1:1' | '4:5';

export type SourceType =
  /** Compte officiel du candidat ou de son parti. */
  | 'official'
  /** Interview / émission d'un média. */
  | 'interview'
  /** Débat entre plusieurs personnalités. */
  | 'debate'
  /** Meeting, discours public. */
  | 'speech'
  /** Programme écrit, communiqué, tribune. */
  | 'program'
  | 'other';

export type CandidateStatus =
  /** Liste officielle publiée par le Conseil constitutionnel. */
  | 'official'
  /** Candidature déclarée publiquement. */
  | 'declared'
  /** Personnalité pressentie / candidature possible. */
  | 'potential'
  /** S'est retiré(e). */
  | 'withdrawn';

export interface Candidate {
  /** Identifiant stable, kebab-case ASCII (ex. "jean-dupont"). */
  id: string;
  /** Nom complet affiché. */
  name: string;
  /** Nom du parti / mouvement. */
  party: string;
  /** Sigle court (ex. "LFI", "RN"). */
  partyShort: string;
  status: CandidateStatus;
  /** Site officiel, si connu. */
  website?: string;
  /** Comptes officiels (URL complètes), utilisés par le pipeline et affichés. */
  socials?: Partial<Record<'youtube' | 'tiktok' | 'instagram' | 'facebook' | 'x', string>>;
}

export interface Theme {
  /** Identifiant stable, kebab-case ASCII (ex. "retraites"). */
  id: string;
  /** Libellé affiché (ex. "Retraites"). */
  label: string;
}

export interface Clip {
  /** Identifiant stable unique dans tout le fichier. */
  id: string;
  platform: Platform;
  /** URL canonique de la source originale (toujours affichée à l'utilisateur). */
  url: string;
  /**
   * Identifiant propre à la plateforme :
   *  - youtube   : l'ID vidéo à 11 caractères
   *  - tiktok    : l'ID numérique de la vidéo
   *  - instagram : le shortcode du post/reel
   *  - facebook  : absent (on utilise `url`)
   *  - video     : absent (on utilise `mediaUrl`)
   *  - text      : absent
   */
  videoId?: string;
  /** Pour platform = 'video' : URL directe du fichier lisible (MP4/HLS). */
  mediaUrl?: string;
  /** Début de l'extrait, en secondes depuis le début de la vidéo source. */
  start?: number;
  /** Fin de l'extrait, en secondes. end > start. Durée cible : 20 à 150 s. */
  end?: number;
  /** Durée de l'extrait en secondes (end - start si connus). */
  durationSec?: number;
  aspect?: AspectRatio;
  /** Miniature (URL https). Optionnelle : l'app sait en déduire pour YouTube. */
  thumbnail?: string;
  /** Titre de la vidéo source, tel que publié. */
  sourceTitle: string;
  /** Émetteur : nom de la chaîne / du média / du compte (ex. "France Inter"). */
  sourceName: string;
  sourceType: SourceType;
  /** Date de publication / diffusion, ISO 8601 (YYYY-MM-DD ou date-heure). */
  publishedAt: string;
  /**
   * Résumé factuel et neutre de CE QUE DIT le candidat dans l'extrait,
   * à la 3e personne, attribué ("Il/Elle propose…", "affirme que…").
   * 1 à 3 phrases, sans adjectif évaluatif.
   */
  summary: string;
  /** Citation verbatim courte tirée de la transcription (facultatif). */
  quote?: string;
  /**
   * Pour platform = 'text' : le texte complet de la citation à afficher.
   * (Peut aussi servir de sous-titre de secours pour les autres plateformes.)
   */
  text?: string;
  /**
   * true si un humain a vérifié l'attribution, les bornes et le résumé.
   * false si produit automatiquement (affiché comme "non vérifié").
   */
  verified: boolean;
  /** Langue de l'extrait (BCP 47), "fr" par défaut. */
  lang?: string;
}

export interface Position {
  candidateId: string;
  /**
   * Résumé neutre en UNE phrase de la position du candidat sur ce Topic
   * (sert au test "à l'aveugle" et à la boussole). Sans nom propre du
   * candidat ni de son parti, pour pouvoir être anonymisé.
   */
  stance: string;
  /** Au moins un clip. Le plus récent en premier. */
  clips: Clip[];
}

export interface Topic {
  /** Identifiant stable, kebab-case ASCII. */
  id: string;
  themeId: string;
  /**
   * La question précise, formulée de façon neutre et ouverte
   * (ex. "Quel âge légal de départ à la retraite ?").
   */
  question: string;
  /** Contexte factuel neutre en 1-2 phrases (facultatif). */
  context?: string;
  /** Mots-clés (utilisés par le pipeline pour le rapprochement). */
  keywords?: string[];
  /** Date ISO du clip le plus récent du Topic. */
  updatedAt: string;
  /**
   * Positions des candidats qui se sont exprimés. L'ORDRE DE CE TABLEAU
   * N'A AUCUNE SIGNIFICATION : l'app réordonne via le moteur de neutralité.
   * Au plus une Position par candidat.
   */
  positions: Position[];
}

export interface ContentMeta {
  schemaVersion: number;
  /** Date ISO de génération. */
  generatedAt: string;
  /** true = données de démonstration (candidats fictifs). Affiché en bannière. */
  demo: boolean;
  /** Titre lisible du jeu de données (ex. "Présidentielle 2027"). */
  title: string;
  /** Texte de méthodologie affiché dans l'écran Transparence (Markdown simple). */
  methodology?: string;
  /** Avertissements globaux (ex. "liste des candidats non officielle"). */
  notices?: string[];
}

export interface Content {
  meta: ContentMeta;
  candidates: Candidate[];
  themes: Theme[];
  topics: Topic[];
}

// ---------------------------------------------------------------------------
// Données locales à l'utilisateur (jamais envoyées nulle part)
// ---------------------------------------------------------------------------

export type RatingValue = 'agree' | 'neutral' | 'disagree';

/** Avis privé de l'utilisateur sur la position d'un candidat sur un Topic. */
export interface RatingEntry {
  topicId: string;
  candidateId: string;
  value: RatingValue;
  /** Date ISO de l'avis. */
  at: string;
  /** true si l'avis a été donné en mode "à l'aveugle" (sans voir le nom). */
  blind: boolean;
}

/** Clip ajouté manuellement par l'utilisateur depuis l'app (stocké localement). */
export interface UserClip {
  /** Préfixé "user-". */
  id: string;
  candidateId: string;
  /** Topic existant… */
  topicId?: string;
  /** …ou nouveau Topic proposé par l'utilisateur. */
  newTopic?: { question: string; themeId: string };
  clip: Clip;
  /** Résumé de position si le candidat n'a pas encore de Position sur ce Topic. */
  stance?: string;
  createdAt: string;
}
