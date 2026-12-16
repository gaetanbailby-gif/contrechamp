# Contrechamp — architecture et spécification

> « Chaque idée, tous les points de vue. »
>
> Au cinéma, le *champ / contrechamp* montre alternativement les deux côtés d'une
> conversation. L'app fait pareil avec la présidentielle : une idée exprimée par
> un candidat (le champ), puis la même question traitée par les autres (les
> contrechamps).

## 1. Le produit

App mobile (iPhone d'abord, aussi Android et web/PWA) au format « Reels » :

- **Swipe vertical** (haut/bas) : on passe d'une **idée / question précise** à une autre
  (« Quel âge légal de départ à la retraite ? »).
- **Swipe horizontal** (gauche/droite) : **la même question** traitée par **chaque
  candidat**, chacun avec un court extrait vidéo (20 s à 2 min 30) tiré d'un discours,
  d'une interview TV/radio, d'un débat, ou de ses comptes officiels
  (YouTube, TikTok, Instagram, Facebook).
- Chaque extrait est accompagné d'un **résumé factuel neutre**, de la **source**
  (média, date, lien vers l'original), et d'un badge **« non vérifié »** s'il a été
  produit automatiquement.

### 1.1 Engagements de neutralité (non négociables, à respecter dans le code)

1. **Aucun algorithme de recommandation.** Rien n'est classé selon l'engagement,
   les vues, les likes, ni selon les avis de l'utilisateur. Les avis privés de
   l'utilisateur ne modifient JAMAIS l'ordre ou le contenu du fil.
2. **Ordre du fil choisi par l'utilisateur et explicable** : `recent` (questions les
   plus récemment mises à jour d'abord), `theme` (groupées par thème, ordre alphabétique
   des libellés), `shuffle` (aléatoire équitable, graine = date du jour, identique pour
   toute la journée). La graine du jour est **partagée** par le fil, la Transparence et
   le test à l'aveugle (`state/session.ts`, `useDailySeed`) et recalculée au retour de
   l'app au premier plan, pour que le rapport décrive le fil affiché.
3. **Rotation équitable du candidat « en tête »** : pour chaque question, le premier
   extrait montré (avant de swiper) est attribué par un algorithme d'équilibrage :
   on parcourt les questions dans l'ordre du fil, et on choisit, parmi les candidats
   ayant un extrait sur cette question, celui qui a été « en tête » le moins de fois
   jusque-là (départage par hasard déterministe). Résultat : chaque candidat ouvre à peu
   près le même nombre de questions. Les candidats **retirés** (`withdrawn`) n'entrent
   dans ce choix que si aucun candidat actif n'a d'extrait sur la question (sinon,
   n'ayant que quelques anciens extraits, ils ouvriraient presque toutes « leurs »
   questions) ; leurs extraits restent visibles, après ceux des candidats actifs, avec
   le badge « Retiré(e) ».
4. **Ordre des contrechamps également tourné** : après le candidat en tête, les autres
   candidats ayant un extrait suivent dans un ordre mélangé (déterministe par question et
   par jour), jamais un ordre fixe (pas de « 2e place » permanente) ; les candidats
   retirés viennent après les actifs, mélangés eux aussi. Seuls les candidats ayant un
   extrait ont un slide. Si l'option est activée (défaut : oui), les candidats non
   retirés **sans extrait** sur cette question sont nommés ensemble, par **ordre
   alphabétique**, sur une seule carte neutre en fin de question : « Aucune intervention
   trouvée sur ce sujet dans les sources analysées à ce jour. » (formulation qui ne
   laisse pas entendre que le candidat se tait). Une carte commune évite d'imposer
   jusqu'à 30 slides vides à swiper, et l'ordre alphabétique est explicable.
5. **Un seul « slide » par candidat et par question**, quel que soit le nombre
   d'extraits : un candidat très présent dans les médias n'obtient pas plus de slides.
   Les extraits supplémentaires sont accessibles via un bouton « Autre extrait (2/3) ».
6. **Traitement visuel identique** pour tous : interface monochrome, aucune couleur de
   parti, avatar = initiales sur fond gris identique, pas de photo.
7. **Transparence** : un écran montre, par candidat, le nombre de questions couvertes,
   la durée totale d'extraits, le nombre de fois « en tête » dans le fil du jour, et
   signale les déséquilibres. Tout est calculé sur les questions du fil du jour, avec les
   réglages actuels (filtre de thèmes compris) et la même graine que le fil ; les
   candidats retirés sont listés (badge « Retiré(e) ») mais n'entrent pas dans les écarts
   signalés. La méthodologie est affichée.
8. **Vie privée** : avis, réglages et ajouts restent sur l'appareil (stockage local).
   Aucune télémétrie, aucun compte.

## 2. Pile technique

- **Expo SDK 58** (React Native 0.88, React 19.3, New Architecture), **expo-router**
  (routes dans `src/app/`), TypeScript strict, React Compiler activé.
- Lecteurs : `react-native-youtube-iframe` (YouTube natif), `react-native-webview`
  (TikTok / Instagram / Facebook natif), `expo-video` (fichiers vidéo directs),
  `<iframe>` sur le web.
- Stockage : `@react-native-async-storage/async-storage` (fonctionne aussi sur le web).
- Icônes : `@expo/vector-icons` (Ionicons) ; SF Symbols via `expo-symbols` possible sur iOS.
- Autres déjà installés : `expo-image`, `expo-linear-gradient`, `expo-blur`,
  `expo-haptics`, `expo-clipboard`, `expo-web-browser`, `expo-linking`,
  `react-native-gesture-handler`, `react-native-reanimated`, `react-native-safe-area-context`.
- Tests : `jest` + preset `jest-expo` (`npm test`).
- **Ne pas modifier `package.json`** (les dépendances sont figées ; `npx expo install`
  ne fonctionne pas dans cet environnement car api.expo.dev est bloqué). Si une
  dépendance manque, le signaler dans le rapport final au lieu de l'ajouter.
- Expo évolue vite : vérifier les API dans les types de `node_modules/` (source de
  vérité) plutôt que de mémoire.

## 3. Arborescence et responsabilités

```
shared/
  content.schema.json     # JSON Schema du fichier de contenu (miroir de src/types/content.ts)
  themes.json             # Taxonomie des thèmes (identique pour la démo et le pipeline)
src/
  types/content.ts        # LE modèle de données (Content, Topic, Position, Clip…)
  theme/tokens.ts         # Design tokens (monochrome, neutralité visuelle)
  neutrality/             # Moteur d'équité — fonctions pures, testées
    random.ts             #   hashString (FNV-1a), mulberry32, seededShuffle, dailySeed
    feed.ts               #   buildFeed : ordre des questions + rotation des candidats
    stats.ts              #   computeBalance : rapport de transparence
    compass.ts            #   computeCompass : boussole personnelle (à partir des avis)
    index.ts              #   ré-exports
  lib/
    platforms.ts          # parseVideoUrl, embedUrl, thumbnailUrl, platformLabel
    format.ts             # formatDuration (1:24), formatDateFr (12 déc. 2026), initials
  data/
    demo.json             # (dans assets/data/demo.json) jeu de démonstration FICTIF
    validate.ts           # validation runtime tolérante (écarte les entrées invalides)
    merge.ts              # fusion contenu + ajouts personnels (UserClip)
    content-loader.ts     # chargement : URL distante → cache local → démo embarquée
    ContentProvider.tsx   # contexte React useContent()
  state/
    storage.ts            # wrapper AsyncStorage JSON (try/catch, valeurs par défaut)
    SettingsProvider.tsx  # useSettings()
    RatingsProvider.tsx   # useRatings()
    UserClipsProvider.tsx # useUserClips()
    session.ts            # état de session non persisté (ex. son coupé/activé) si utile
  components/
    ui/                   # primitives partagées : Avatar, Chip, IconButton, Screen,
                          # SectionTitle, Segmented, Toggle row, Badge, EmptyState…
    player/               # ClipPlayer (.tsx natif / .web.tsx), TextClipCard, contrôles
    feed/                 # Feed (pager vertical), TopicRow (pager horizontal),
                          # ClipSlide, SlideOverlay, CandidateDots, EmptyPositionSlide,
                          # Onboarding / SwipeHint, EndCard, ClipDetailsSheet
  app/                    # routes expo-router
    _layout.tsx           # Stack racine + providers + thème sombre forcé
    (tabs)/_layout.tsx    # onglets : Fil, Thèmes, Boussole, Transparence
    (tabs)/index.tsx      # Fil (le pager) ; params ?topic=<id>&candidate=<id>
    (tabs)/themes.tsx     # Explorer par thème / question ; filtres de thèmes du fil
    (tabs)/boussole.tsx   # Boussole personnelle
    (tabs)/transparence.tsx # Équilibre, méthodologie, sources, candidats
    reglages.tsx          # (modal) réglages
    ajouter.tsx           # (modal) ajouter une vidéo à la main (+ aperçu lecteur)
    test-aveugle.tsx      # (plein écran) test à l'aveugle
    candidat/[id].tsx     # fiche candidat : ses positions, liens officiels
    +html.tsx             # (web) balises PWA
assets/data/demo.json     # contenu de démonstration fictif
public/                   # fichiers statiques web : manifest.json, content.json…
pipeline/                 # Python : production du contenu réel (voir §8)
.github/workflows/        # CI : contenu planifié + déploiement web
```

## 4. Contrats d'API internes (à respecter exactement)

### 4.1 Neutralité (`src/neutrality/`)

```ts
// random.ts
export function hashString(input: string): number;           // FNV-1a 32 bits, non signé
export function mulberry32(seed: number): () => number;       // [0,1)
export function seededShuffle<T>(items: readonly T[], seed: string): T[]; // Fisher-Yates, ne mute pas
export function dailySeed(date?: Date): string;               // 'YYYY-MM-DD' en heure LOCALE

// feed.ts
export type TopicOrder = 'recent' | 'theme' | 'shuffle';
export interface FeedSlide { candidate: Candidate; position: Position } // toujours ≥ 1 clip
export interface FeedTopic {
  topic: Topic;
  theme: Theme | undefined;
  slides: FeedSlide[];          // candidats AVEC extrait uniquement ; slides[0] = candidat en tête
  missing: Candidate[];         // candidats non retirés SANS extrait, ordre alphabétique (fr) ;
                                // [] si showEmptyPositions = false. Affichés sur UNE carte neutre.
  leadCandidateId: string;
}
export interface BuildFeedOptions {
  order: TopicOrder;
  seed: string;                 // ex. dailySeed()
  themeFilter?: string[];       // vide/absent = tous les thèmes
  showEmptyPositions?: boolean; // défaut true
}
export function buildFeed(content: Content, options: BuildFeedOptions): FeedTopic[];
```

Règles de `buildFeed` :
- Ignore les Topics sans aucune Position ayant au moins un clip, et les Positions dont
  le `candidateId` est inconnu. Les candidats `withdrawn` ne figurent jamais dans
  `missing` (mais leurs positions existantes gardent un slide).
- `recent` : tri par `updatedAt` décroissant, départage par `id`.
  `theme` : par libellé de thème (`localeCompare` 'fr'), puis `updatedAt` décroissant.
  `shuffle` : `seededShuffle(topics, seed)`.
- Attribution du candidat en tête : équilibrage glouton décrit en §1.1-3, parmi les
  candidats non retirés ayant un extrait (repli sur les retirés si aucun actif).
  Départage : plus petit `hashString(seed + '|' + topic.id + '|' + candidate.id)`.
- Slides suivants : candidats actifs avec extrait (hors tête) via
  `seededShuffle(…, seed + '|' + topic.id)`, puis candidats retirés avec extrait via le
  même mélange.
- `missing` (si `showEmptyPositions`) : candidats sans extrait, statut ≠ `withdrawn`,
  triés par `name.localeCompare(…, 'fr')` puis `id` (`compareByName`) — indépendant de
  la graine.
- Déterministe : mêmes entrées → même sortie.

```ts
// stats.ts
export interface CandidateStats {
  candidate: Candidate;
  topicsCovered: number;        // nb de Topics DU FEED FOURNI où il a une Position
  clipCount: number;
  totalSeconds: number;         // somme des durées (durationSec, sinon end-start, sinon 0)
  leadCount: number;            // nb de fois en tête dans le feed fourni
  shareOfLeads: number;         // 0..1
  shareOfSeconds: number;       // 0..1
}
export interface BalanceReport {
  perCandidate: CandidateStats[]; // ordre alphabétique du nom (fr)
  topicCount: number;             // nb de questions du feed fourni (filtre de thèmes compris)
  leadSpread: number;             // max(leadCount) - min(leadCount) parmi candidats NON retirés ayant ≥1 position
  warnings: string[];             // phrases en français, neutres (ex. couverture < 50 % des questions)
}
export function computeBalance(content: Content, feed: FeedTopic[]): BalanceReport;
// Toutes les mesures portent sur les questions présentes dans `feed` (positions lues sur
// feed[i].topic) : le rapport décrit exactement le fil affiché.

// compass.ts
export interface CompassEntry {
  candidate: Candidate;
  agree: number; neutral: number; disagree: number; total: number;
  score: number | null;           // (agree - disagree) / total, null si total = 0 ; affiché seulement si sufficient
  sufficient: boolean;            // total >= MIN_COMPASS_RATINGS (3)
  rankScore: number | null;       // (agree - disagree) / (total + COMPASS_SHRINK (3)), null si !sufficient
}
export function computeCompass(
  content: Content,
  ratings: RatingEntry[],
  opts?: { blindOnly?: boolean; themeId?: string },
): CompassEntry[];
// Un avis compté par couple (question, candidat) : blindOnly → l'avis à l'aveugle ;
// sinon le plus récent (`at`) entre l'avis du fil et l'avis à l'aveugle.
// Tri : d'abord les entrées `sufficient`, par rankScore décroissant (puis score, puis nom) ;
// ensuite toutes les autres (« pas assez d'avis », y compris sans avis) par ordre alphabétique.
```

### 4.2 Utilitaires (`src/lib/`)

```ts
// platforms.ts
export interface ParsedVideo { platform: Platform; videoId?: string; url: string; aspect?: AspectRatio; start?: number }
export function parseVideoUrl(input: string): ParsedVideo | null;
//  youtube : youtube.com/watch?v=, youtu.be/, /shorts/ (aspect 9:16), /live/, /embed/, m.youtube.com, ?t=1m30s / &start=
//  tiktok  : tiktok.com/@user/video/<id> (aspect 9:16) ; vm.tiktok.com/… → videoId absent (lien court non résolu)
//  instagram : instagram.com/reel/<code>, /reels/<code>, /p/<code>, /tv/<code>
//  facebook : facebook.com/…/videos/<id>, fb.watch/…, facebook.com/reel/<id>, watch/?v=
//  video : URL https finissant par .mp4/.m3u8/.webm/.mov
export function embedUrl(clip: Clip, opts?: { autoplay?: boolean; muted?: boolean }): string | null;
export function thumbnailUrl(clip: Clip): string | null;      // clip.thumbnail, sinon i.ytimg.com/vi/<id>/hqdefault.jpg
export function platformLabel(p: Platform): string;            // 'YouTube', 'TikTok'…
export function clipDuration(clip: Clip): number | null;       // durationSec ?? end-start

// format.ts
export function formatDuration(seconds: number): string;      // 84 → '1:24', 3725 → '1:02:05'
export function parseDuration(input: string): number | null;  // '1:24' → 84, '90' → 90
export function formatDateFr(iso: string): string;            // '2026-12-12' → '12 déc. 2026'
export function initials(name: string): string;               // 'Jean-Luc Martin' → 'JM'
```

### 4.3 Données et état

```ts
// data/ContentProvider.tsx
export function ContentProvider(props: { children: React.ReactNode }): JSX.Element;
export function useContent(): {
  content: Content;               // contenu fusionné avec les ajouts personnels
  baseContent: Content;           // sans les ajouts personnels
  status: 'loading' | 'ready' | 'error';
  source: 'remote' | 'cache' | 'demo';
  error?: string;
  reload(): Promise<void>;
};
// Chargement : si settings.dataMode === 'demo' → démo embarquée.
// Sinon URL = settings.contentUrl ?? process.env.EXPO_PUBLIC_CONTENT_URL
//   ?? (web, seulement si le build a EXPO_PUBLIC_HAS_CONTENT=1 : '<EXPO_BASE_URL>/content.json')
// → fetch (timeout 10 s) → validate → cache (AsyncStorage, avec l'URL) ; en cas d'échec :
// cache s'il vient de la même URL, sinon démo. Le contenu invalide n'écrase jamais un cache valide.
// (Sans EXPO_PUBLIC_HAS_CONTENT, le build web ne demande pas content.json : pas de 404 en console.)

// state/SettingsProvider.tsx
export interface Settings {
  topicOrder: TopicOrder;          // défaut 'recent'
  themeFilter: string[];           // défaut [] (= tous)
  showEmptyPositions: boolean;     // défaut true
  autoplay: boolean;               // défaut true
  startMuted: boolean;             // défaut false (true forcé sur le web pour l'autoplay)
  autoAdvance: boolean;            // défaut false : à la fin d'un extrait, passer au candidat suivant
  contentUrl: string | null;       // défaut null
  dataMode: 'auto' | 'demo';       // défaut 'auto'
  onboardingDone: boolean;         // défaut false
}
export function useSettings(): { settings: Settings; ready: boolean; update(patch: Partial<Settings>): void; reset(): void };

// state/RatingsProvider.tsx
export function useRatings(): {
  ratings: RatingEntry[];
  getRating(topicId: string, candidateId: string, blind?: boolean): RatingEntry | undefined; // défaut : avis du fil
  rate(topicId: string, candidateId: string, value: RatingValue | null, blind?: boolean): void; // null = effacer
  clearAll(): void;
};
// Un couple (question, candidat) a au plus DEUX avis indépendants : fil (blind=false) et
// test à l'aveugle (blind=true). L'un ne remplace ni n'efface jamais l'autre.

// state/session.ts (non persisté)
export function useSessionMuted(): [boolean, (value: boolean) => void];
export function useDailySeed(): string;     // graine du jour partagée ; recalculée sur AppState 'active'
export function refreshSessionSeed(): string; // recalcule (notifie si la date a changé) et renvoie la graine

// state/UserClipsProvider.tsx
export function useUserClips(): {
  userClips: UserClip[];
  add(input: Omit<UserClip, 'id' | 'createdAt'>): UserClip;
  remove(id: string): void;
  clearAll(): void;
};
```

Clés de stockage (préfixe `contrechamp:v1:`) : `settings`, `ratings`, `userClips`,
`contentCache`. Toute lecture est tolérante (JSON invalide → valeur par défaut).

### 4.4 Lecteur (`src/components/player/`)

```ts
export interface ClipPlayerProps {
  clip: Clip;
  active: boolean;     // slide visible et au repos : peut charger/lire. false → poster seul (AUCUNE WebView montée)
  paused: boolean;     // contrôlé par le parent
  muted: boolean;
  width: number;
  height: number;      // zone disponible (plein écran du slide)
  onTogglePause(): void;
  onToggleMute(): void;
  onEnded?(): void;    // fin de l'extrait (end atteint, ou fin vidéo)
  onError?(message: string): void;
}
export function ClipPlayer(props: ClipPlayerProps): JSX.Element; // ClipPlayer.tsx (natif) + ClipPlayer.web.tsx
```

Exigences :
- **Les gestes de swipe doivent toujours fonctionner** : la WebView / l'iframe ne doit pas
  capturer les gestes (`pointerEvents="none"` sur le média, `scrollEnabled={false}`) ; un
  calque transparent capte le **tap** (pause/lecture). Contrôles propres : icône lecture
  quand en pause, bouton son, barre de progression fine (YouTube/vidéo : temps réel ;
  TikTok si l'API postMessage le permet ; texte : minuteur).
- YouTube : bornes `start`/`end` respectées (`initialPlayerParams` en natif ;
  `start`/`end`/`playsinline=1`/`enablejsapi=1` sur le web, commandes via
  `postMessage`). Vidéo 16:9 centrée sur fond flouté de sa miniature ; 9:16 plein cadre.
  Si l'intégration est interdite (erreurs 101/150/153…) → carte de repli « Lecture
  intégrée impossible » + bouton « Ouvrir sur YouTube ».
- TikTok : lecteur `https://www.tiktok.com/player/v1/<id>?…` (autoplay, sans infos musique,
  sans suggestions).
- Instagram / Facebook (pas d'API de contrôle) : poster + bouton « Lire ici » qui passe en
  mode interactif dans un cadre central (≤ 75 % de la hauteur, gestes actifs dans le
  cadre, marges libres pour swiper, bouton ✕), + bouton « Ouvrir dans Instagram/Facebook ».
- `video` : `expo-video`, seek à `start`, arrêt à `end`.
- `text` : `TextClipCard` — grande citation, source, minuteur basé sur `durationSec`
  (défaut 12 s) qui appelle `onEnded`.
- Sur le web, l'autoplay exige le son coupé : démarrer muet, l'utilisateur active le son.
- Le lecteur ne gère PAS le texte d'overlay (question, candidat, résumé) : c'est le rôle
  de `ClipSlide` / `SlideOverlay`.

### 4.5 Fil (`src/components/feed/`)

- Pager vertical = `FlatList` `pagingEnabled` (une page = hauteur du conteneur), chaque
  item = `TopicRow` = `FlatList` horizontale `pagingEnabled`. `getItemLayout`, fenêtre
  de rendu réduite (`windowSize` ~3), `removeClippedSubviews` sur natif.
- Un seul lecteur actif à la fois : (question visible) × (slide horizontal visible),
  et seulement quand le scroll est au repos.
- Position horizontale mémorisée par question.
- Overlay : en haut, chip du thème + question ; en bas, avatar/nom/parti, résumé (2-3
  lignes, « plus » pour déplier), ligne source (média · date · durée · plateforme), badge
  « Non vérifié » si `verified === false`, badge « Ajout personnel » si clip utilisateur ;
  indicateur de candidats (points + « 2/7 ») ; colonne d'actions à droite :
  D'accord / Pas d'accord (bascule, re-tap = effacer ; appui long = « Mitigé »),
  Détails (feuille : position, résumé, citation, source, autres extraits), Ouvrir
  l'original, Son.
- Fin d'extrait : carte « Revoir · Candidat suivant → · Question suivante ↓ » (ou
  avance automatique si `autoAdvance`).
- Première ouverture : coach marks (↕ idées, ↔ candidats, pas d'algorithme).
- Web : flèches du clavier (↑ ↓ ← →) + boutons discrets de navigation.
- Bannière « Démo — candidats fictifs » si `content.meta.demo`.

## 5. Routes et écrans

| Route | Contenu |
|---|---|
| `(tabs)/index` | Fil. Params `topic`, `candidate` pour démarrer à une question/un candidat. |
| `(tabs)/themes` | Thèmes (compte de questions), questions d'un thème (nb de candidats couverts), bascule « dans mon fil » par thème (→ `settings.themeFilter`). Tap question → `/?topic=…`. |
| `(tabs)/boussole` | Avis donnés, barres divergentes par candidat (d'accord / mitigé / pas d'accord), score et « n avis » (score affiché à partir de 3 avis ; en dessous « — » et « pas assez d'avis », groupe séparé en ordre alphabétique), avertissement d'une ligne (indicatif), filtres « tous / à l'aveugle » et thème, bouton test à l'aveugle, réinitialiser (confirmation). Mention : « Calculé uniquement sur ce téléphone. N'influence jamais le fil. » Le paramètre `?filtre=aveugle` est consommé après usage. |
| `test-aveugle` | Questions avec ≥ 2 positions (ordre mélangé du jour). Positions anonymisées « Proposition A, B, C… » (champ `stance`) en ordre mélangé ; 3 boutons par proposition ; « Révéler » affiche les noms et **fige** les avis de la question (« Avis figés après la révélation ») ; avis enregistrés `blind: true`, séparément des avis du fil (jamais pré-sélectionnés depuis le fil). |
| `(tabs)/transparence` | Ce que l'app fait / ne fait pas ; équilibre par candidat (`computeBalance` sur le fil du jour : mêmes réglages, filtre de thèmes et graine que le fil) ; avertissements ; méthodologie (`meta.methodology`) ; état des données (source, date, démo) ; liste des candidats (statut, liens officiels → `candidat/[id]`) ; accès Réglages et Ajouter. |
| `reglages` | Ordre du fil (3 choix expliqués), afficher les candidats sans extrait, lecture auto, démarrer muet, avance auto, URL des données + Recharger, mode démo, revoir l'onboarding, effacer avis / ajouts, à propos. |
| `ajouter` | Coller une URL → détection plateforme/ID → aperçu (ClipPlayer) → candidat, question existante ou nouvelle (+ thème), début/fin (mm:ss), résumé (obligatoire), position en une phrase si nouvelle → enregistré localement (`UserClip` ; un ajout sur une question créée par un autre ajout garde aussi `newTopic`, pour survivre à la suppression du premier). Début/fin appliqués à l'aperçu après 600 ms sans frappe ou à la sortie du champ (pas de rechargement du lecteur à chaque touche). Confirmation affichée sous le bouton d'enregistrement (+ annonce d'accessibilité). Liste des ajouts avec suppression. |
| `candidat/[id]` | Nom, parti, statut, liens officiels, questions où il/elle s'exprime (question + position) → ouvre le fil sur ce candidat ; nombre de questions sans intervention trouvée. |

Langue de l'interface : **français**, ton sobre et factuel. Pas d'emoji dans l'UI.

## 6. Jeu de démonstration (`assets/data/demo.json`)

Candidats **fictifs** (noms et partis inventés, sans ressemblance avec des personnalités
ou partis réels), positions variées et plausibles, clips de type `text` (citations de
programmes fictifs) pour que l'UX soit testable sans réseau. `meta.demo = true`.

## 7. Web / PWA / iPhone

- Expo web en sortie `single` (SPA) pour GitHub Pages ; `public/manifest.json` + balises
  Apple dans `src/app/+html.tsx` (installation « Sur l'écran d'accueil »).
- iPhone natif : Expo Go (développement) ou EAS Build + TestFlight (compte Apple Developer).

## 8. Pipeline de contenu (`pipeline/`, Python 3.11+)

1. **Découverte** (équitable : même fenêtre temporelle, même quota par candidat) :
   YouTube Data API v3 — chaînes officielles des candidats + liste fixe et équilibrée de
   chaînes médias (identique pour tous) ; recherche par nom de candidat. Les URLs
   TikTok / Instagram / Facebook (pas d'API de recherche publique) viennent de
   `config/manual_clips.yaml` (curation humaine).
2. **Transcriptions** : `youtube-transcript-api` (fr), repli `yt-dlp` (sous-titres auto).
3. **Segmentation** (Claude API, sortie structurée) : extraits de 20 à 150 s, une idée par
   extrait, bornes en secondes, résumé neutre attribué, citation verbatim, proposition de
   question.
4. **Rapprochement** (Claude) : regroupe les segments de tous les candidats sous des
   questions canoniques neutres ; cherche activement les contrechamps manquants.
5. **Audit de neutralité** (Claude, second passage) : formulation des questions, résumés,
   positions — signale et reformule les termes chargés.
6. **Construction** : `public/content.json` validé contre `shared/content.schema.json`
   + rapport d'équilibre `pipeline/out/report.md`.

Format de `pipeline/config/candidates.yaml` :

```yaml
updated: "2026-12-16"
notice: "Liste non officielle…"
candidates:
  - id: prenom-nom
    name: Prénom Nom
    party: Nom du parti
    partyShort: SIGLE
    status: declared          # official | declared | potential | withdrawn
    website: https://…
    socials: { youtube: https://www.youtube.com/@…, tiktok: …, instagram: …, facebook: …, x: … }
    youtubeChannelId: UC…     # facultatif
    aliases: ["…"]            # facultatif (variantes du nom pour la recherche)
    sources: ["https://… (justification du statut)"]
```
