# Parallax

**Présidentielle 2027 : chaque idée, tous les points de vue.**

Parallax est une application pour iPhone (et aussi Android et navigateur web) qui
permet de suivre l'élection présidentielle française d'avril 2027 au format « Reels » :
de courts extraits vidéo de discours, d'interviews télé ou radio, de débats et de comptes
officiels des candidats.

- **Glisser vers le haut ou le bas** : on passe à une autre idée, une question précise
  (« Quel âge légal de départ à la retraite ? »).
- **Glisser vers la gauche ou la droite** : on voit **la même question traitée par chacun
  des autres candidats**. C'est l'effet *parallaxe* : la même idée, vue depuis chaque camp.

Il n'y a **aucun algorithme de recommandation** : rien n'est classé selon les vues, les
likes ou vos réactions, et chaque candidat est présenté de la même façon.

| Le fil | La parallaxe | Thèmes | Boussole | Transparence |
|---|---|---|---|---|
| ![Fil](docs/screenshots/fil.png) | ![Parallaxe](docs/screenshots/parallaxe.png) | ![Thèmes](docs/screenshots/themes.png) | ![Boussole](docs/screenshots/boussole.png) | ![Transparence](docs/screenshots/transparence.png) |

*Captures réalisées avec le jeu de démonstration : candidats et partis fictifs.*

---

## Sommaire

1. [Engagements de neutralité](#engagements-de-neutralité)
2. [Fonctionnalités](#fonctionnalités)
3. [Essayer sur iPhone en 5 minutes](#essayer-sur-iphone-en-5-minutes)
4. [Les 3 façons d'installer l'app sur iPhone](#les-3-façons-dinstaller-lapp-sur-iphone)
5. [D'où vient le contenu réel](#doù-vient-le-contenu-réel)
6. [Structure du projet](#structure-du-projet)
7. [Commandes de développement](#commandes-de-développement)
8. [Limites connues](#limites-connues)
9. [Licence](#licence)

---

## Engagements de neutralité

Ces règles sont inscrites dans le code (`src/neutrality/`, testé automatiquement) et
détaillées dans [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) §1.1.

1. **Aucun algorithme de recommandation.** Vos avis (« D'accord », « Pas d'accord »)
   restent privés et ne modifient jamais l'ordre ni le contenu du fil.
2. **Un ordre que vous choisissez et qui s'explique** : questions les plus récentes, par
   thème, ou tirage au sort du jour (le même pour toute la journée).
3. **Le premier candidat montré change d'une question à l'autre** : un calcul
   d'équilibrage fait en sorte que chaque candidat ouvre à peu près autant de questions.
4. **Pas de deuxième place fixe** : les autres candidats suivent dans un ordre mélangé
   chaque jour. Ceux qui n'ont pas d'extrait sur la question apparaissent avec une carte
   neutre : « Aucune intervention trouvée sur ce sujet dans les sources analysées à ce
   jour. »
5. **Un seul écran par candidat et par question**, même si un candidat a beaucoup plus
   d'extraits qu'un autre. Les extraits supplémentaires sont accessibles par un bouton.
6. **Le même traitement visuel pour tous** : interface en noir et blanc, aucune couleur de
   parti, aucune photo, les mêmes initiales sur fond gris pour chacun.
7. **Transparence** : un écran mesure l'équilibre entre candidats (questions couvertes,
   durée des extraits, nombre de fois en premier) et signale les déséquilibres. La
   méthode est publiée.
8. **Vie privée** : avis, réglages et ajouts restent sur votre téléphone. Pas de compte,
   pas de mesure d'audience, pas de publicité.

## Fonctionnalités

- **Fil vertical** de questions, **fil horizontal** des candidats sur chaque question.
- **Lecteurs intégrés** : YouTube (bornes de début et de fin respectées), TikTok,
  Instagram et Facebook (lecture dans un cadre, ou ouverture dans l'app d'origine),
  fichiers vidéo directs, et citations écrites.
- Sous chaque extrait : **résumé factuel**, **source** (média, date, durée, plateforme),
  lien vers l'original, badge **« Non vérifié »** pour les résumés produits
  automatiquement et pas encore relus par une personne.
- **Thèmes** : toutes les questions classées par thème, recherche, choix des thèmes
  présents dans votre fil.
- **Boussole personnelle** : vos avis, candidat par candidat. Calculée uniquement sur le
  téléphone, elle n'influence jamais le fil.
- **Test à l'aveugle** : les propositions sont présentées sans le nom de leur auteur
  (« Proposition A, B, C… ») ; les noms sont révélés ensuite.
- **Fiche candidat** : parti, statut de candidature, liens officiels, questions abordées.
- **Ajouter une vidéo** vous-même (lien YouTube, TikTok, Instagram, Facebook), avec ses
  bornes et un résumé. L'ajout reste sur votre téléphone et porte le badge « Ajout
  personnel ».
- **Réglages** : ordre du fil, lecture automatique, son, avance automatique, adresse des
  données, mode démonstration.
- Fonctionne aussi dans un navigateur, avec les flèches du clavier.

---

## Essayer sur iPhone en 5 minutes

La façon la plus rapide, gratuite, sans compte Apple développeur. Il faut un ordinateur
(Mac, Windows ou Linux) et l'iPhone **sur le même réseau Wi-Fi** (l'option `--tunnel`
permet de s'en passer).

1. Sur l'ordinateur, installez **Node.js** (version 22 « LTS ») depuis
   [nodejs.org](https://nodejs.org).
2. Sur l'iPhone, installez **Expo Go** depuis l'App Store.
3. Téléchargez ce projet (bouton vert **Code > Download ZIP** sur GitHub, puis
   décompressez-le), ouvrez un terminal dans le dossier du projet et lancez :

   ```bash
   npm install
   npx expo start --tunnel
   ```

4. Un **QR code** s'affiche dans le terminal. Ouvrez l'appareil photo de l'iPhone,
   visez le QR code et touchez la bannière : l'app s'ouvre dans Expo Go.

Toutes les fonctions utilisées par Parallax sont incluses dans Expo Go : aucune
compilation n'est nécessaire. Sans données réelles publiées, l'app affiche le **jeu de
démonstration** (candidats fictifs), signalé par une bannière.

> Expo Go ne prend en charge que la dernière version d'Expo (ici SDK 58). Si Expo Go
> indique une incompatibilité, mettez-le à jour depuis l'App Store.

## Les 3 façons d'installer l'app sur iPhone

| | Expo Go | Web app (PWA) | App native (TestFlight) |
|---|---|---|---|
| Pour quoi | Essayer, développer | Usage quotidien, gratuit | Usage quotidien, expérience complète |
| Coût | Gratuit | Gratuit | Apple Developer Program : 99 €/an |
| Compte Apple développeur | Non | Non | Oui |
| Mac nécessaire | Non | Non | Non (compilation dans le cloud par EAS) |
| Ordinateur allumé pendant l'usage | Oui | Non | Non |
| Icône sur l'écran d'accueil | Non (dans Expo Go) | Oui | Oui |

1. **Expo Go** : voir ci-dessus.
2. **Web app (PWA) via GitHub Pages** : le dépôt publie automatiquement l'app à l'adresse
   `https://<votre-compte>.github.io/<nom-du-dépôt>/`. Ouvrez-la dans **Safari**, touchez
   **Partager**, puis **Sur l'écran d'accueil**. L'app s'ouvre en plein écran, avec son
   icône, comme une app classique.
3. **App native via EAS Build + TestFlight** : Expo compile l'app dans le cloud,
   l'envoie sur App Store Connect, et vous l'installez avec l'app TestFlight.

Le pas-à-pas détaillé de chaque méthode (création du dépôt GitHub, activation de Pages,
secrets, commandes EAS, TestFlight) est dans **[docs/INSTALL-IPHONE.md](docs/INSTALL-IPHONE.md)**.

---

## D'où vient le contenu réel

L'app lit un fichier unique, `content.json` (format décrit dans
`shared/content.schema.json`). Tant qu'il n'existe pas, elle affiche la démonstration.

- **Le pipeline** (`pipeline/`, en Python) le produit : il cherche les vidéos récentes des
  chaînes YouTube officielles des candidats et d'une liste fixe de médias (la même pour
  tous), récupère les sous-titres, puis utilise Claude (Anthropic) pour découper des
  extraits d'une idée chacun, regrouper les candidats sous des questions communes
  formulées de façon neutre, chercher les réponses des autres candidats, et relire la
  neutralité des formulations. Mode d'emploi : [pipeline/README.md](pipeline/README.md).
- **Clés d'API** : une clé YouTube Data API v3 (gratuite) et une clé Anthropic (payante,
  environ 25 à 45 $ par passage complet). Facultatif : jeton Meta pour les miniatures
  Instagram et Facebook.
- **Mise à jour automatique** : le workflow GitHub `.github/workflows/content.yml` lance
  le pipeline chaque lundi (ou à la demande) avec les secrets `YOUTUBE_API_KEY` et
  `ANTHROPIC_API_KEY`, publie `public/content.json`, puis le site web est republié.
  Sans ces secrets, seuls les extraits ajoutés à la main sont publiés.
- **Curation manuelle** : TikTok, Instagram et Facebook n'offrent pas de recherche
  publique. Leurs vidéos s'ajoutent à la main dans `pipeline/config/manual_clips.yaml`
  (lien, candidat, question, début, fin, résumé). Les extraits sont relus dans
  `pipeline/config/reviews.yaml` (retrait du badge « non vérifié », corrections).
- **Dans l'app**, le bouton **Ajouter une vidéo** (écran Transparence) permet d'ajouter
  un extrait pour soi seul, stocké sur le téléphone.
- **Liste des candidats** : `pipeline/config/candidates.yaml`, sources et incertitudes
  dans [docs/candidats-sources.md](docs/candidats-sources.md).

L'app native trouve le fichier grâce à la variable `EXPO_PUBLIC_CONTENT_URL` (voir
`eas.json` et [docs/INSTALL-IPHONE.md](docs/INSTALL-IPHONE.md)) ou à l'adresse saisie dans
**Réglages > Adresse des données**. La version web le trouve toute seule à côté de ses
fichiers, à condition d'avoir été exportée avec `EXPO_PUBLIC_HAS_CONTENT=1` (le workflow
`web.yml` le fait dès que `public/content.json` existe ; sans ce drapeau, démo).

## Structure du projet

```
src/
  app/            écrans (expo-router) : fil, thèmes, boussole, transparence,
                  réglages, ajouter, test à l'aveugle, fiche candidat
  components/     fil (feed/), lecteurs vidéo (player/), écrans (screens/), interface (ui/)
  neutrality/     règles d'équité : ordre du fil, rotation des candidats, équilibre, boussole
  data/           chargement et validation du contenu, fusion avec les ajouts personnels
  state/          réglages, avis, ajouts (stockés sur l'appareil)
  lib/            reconnaissance des liens vidéo, formats de date et de durée
  theme/          couleurs et typographie (monochrome)
  types/          modèle de données
assets/data/demo.json      jeu de démonstration (fictif)
assets/images/             icône, écran de lancement
public/                    fichiers web : manifest.json, icônes, index.html, content.json
shared/                    schéma du contenu et liste des thèmes
pipeline/                  production du contenu réel (Python)
docs/                      architecture, installation iPhone, sources des candidats
.github/workflows/         web.yml (site web) et content.yml (contenu hebdomadaire)
app.json, app.config.ts    configuration de l'app
eas.json                   profils de compilation iPhone (EAS)
```

## Commandes de développement

```bash
npm install            # installer les dépendances
npx expo start         # serveur de développement (QR code pour Expo Go ; touche w : navigateur)
npm test               # tests (Jest)
npm run typecheck      # vérification des types TypeScript
npm run lint           # ESLint (eslint-config-expo, configuration dans eslint.config.js)
npm run export:web     # export web dans dist/
```

Export web servi sous un sous-dossier (comme sur GitHub Pages) :

```bash
EXPO_BASE_URL=/parallax npx expo export -p web
```

Avec un `public/content.json` (contenu réel), ajoutez `EXPO_PUBLIC_HAS_CONTENT=1` à
l'export ou à `npx expo start` : sans ce drapeau, la version web affiche la démo.

**Identifiant de l'app.** L'identifiant iOS est `app.parallax.ios` et le paquet
Android `app.parallax` (dans `app.json`, clés `ios.bundleIdentifier` et
`android.package`). Un identifiant iOS est unique sur tout l'App Store : si
`app.parallax.ios` est déjà pris quand vous créez l'app, remplacez-le par un
identifiant à vous, par exemple `com.votrenom.parallax`, avant la première
compilation EAS.

## Limites connues

- **Pas d'API publique de recherche pour TikTok, Instagram et Facebook** : leurs vidéos
  doivent être ajoutées à la main. Le contenu automatique vient de YouTube.
- **L'intégration peut être désactivée** par l'auteur d'une vidéo : l'app affiche alors
  « Lecture intégrée impossible » et un bouton pour l'ouvrir sur la plateforme d'origine.
  Instagram et Facebook ne permettent pas de piloter la lecture (pas de bornes de début et
  de fin automatiques).
- **Les résumés automatiques ne sont pas vérifiés** : ils portent le badge « Non vérifié »
  tant qu'une personne ne les a pas relus. Ils peuvent contenir des erreurs d'attribution
  ou de découpage.
- **La liste des candidats n'est pas officielle** avant la publication de la liste du
  Conseil constitutionnel (après la clôture des parrainages, le 12 mars 2027). Elle doit
  être mise à jour régulièrement d'ici là.
- **Le jeu de démonstration est fictif** : noms, partis, citations et médias sont
  inventés.
- La couverture dépend des sources disponibles : un candidat peu présent sur YouTube ou
  sans sous-titres français aura moins d'extraits. L'écran Transparence le signale.
- YouTube bloque souvent la récupération des sous-titres depuis les serveurs de GitHub
  Actions : il peut être nécessaire de lancer cette étape du pipeline sur votre
  ordinateur (voir `pipeline/README.md`).
- Sur le web, la lecture automatique démarre son coupé (règle des navigateurs) : touchez
  le bouton son.

## Licence

[MIT](LICENSE) © Parallax contributors.

Les vidéos restent la propriété de leurs auteurs : l'app les affiche via les lecteurs
officiels des plateformes et renvoie toujours vers l'original.
