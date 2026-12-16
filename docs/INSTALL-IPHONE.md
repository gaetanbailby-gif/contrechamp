# Installer Contrechamp sur iPhone

Trois méthodes, de la plus simple à la plus complète :

| Méthode | Pour quoi | Coût | Ce qu'il faut |
|---|---|---|---|
| [1. Expo Go](#1-expo-go--essayer-en-5-minutes) | Essayer, développer | Gratuit | Un ordinateur allumé, l'app Expo Go |
| [2. Web app (PWA)](#2-web-app-pwa-via-github-pages) | Usage quotidien | Gratuit | Un compte GitHub |
| [3. App native (TestFlight)](#3-app-native-via-eas-build-et-testflight) | Usage quotidien, expérience complète | 99 €/an | Apple Developer Program, compte Expo. **Pas de Mac.** |

Les méthodes 2 et 3 partagent la même étape préalable : [mettre le projet sur GitHub](#0-mettre-le-projet-sur-github).
Le contenu réel (au lieu de la démonstration) est expliqué en [section 4](#4-publier-le-contenu-réel).

---

## 0. Mettre le projet sur GitHub

1. Créez un compte sur [github.com](https://github.com) si vous n'en avez pas.
2. En haut à droite, **+ > New repository**.
   - **Repository name** : `contrechamp` (évitez le nom `<votre-compte>.github.io`,
     qui changerait l'adresse du site).
   - **Public** : GitHub Pages est gratuit pour les dépôts publics (les dépôts privés
     demandent un abonnement payant).
   - Ne cochez rien d'autre, puis **Create repository**.
3. Envoyez le code. Le plus simple sans ligne de commande :
   [GitHub Desktop](https://desktop.github.com) > **File > Add local repository** >
   dossier du projet > **Publish repository**. En ligne de commande, depuis le dossier
   du projet :

   ```bash
   git init            # seulement si le dossier n'est pas déjà un dépôt git
   git add -A
   git commit -m "Contrechamp"
   git branch -M main
   git remote add origin https://github.com/<votre-compte>/contrechamp.git
   git push -u origin main
   ```

---

## 1. Expo Go : essayer en 5 minutes

Aucun compte développeur. L'app tourne depuis votre ordinateur : il doit rester allumé.

1. Installez **Node.js 22 LTS** depuis [nodejs.org](https://nodejs.org) (Mac, Windows ou
   Linux).
2. Installez **Expo Go** sur l'iPhone depuis l'App Store.
3. Récupérez le projet (sur GitHub : **Code > Download ZIP**, puis décompressez), ouvrez
   un terminal dans son dossier :

   ```bash
   npm install
   npx expo start --tunnel
   ```

   Au premier lancement de `--tunnel`, Expo propose d'installer `@expo/ngrok` :
   acceptez. Si l'ordinateur et l'iPhone sont sur le même Wi-Fi, `npx expo start` sans
   `--tunnel` suffit et va plus vite.
4. Visez le **QR code** affiché avec l'**appareil photo** de l'iPhone, touchez la bannière
   « Ouvrir dans Expo Go ».

Tous les modules natifs utilisés par Contrechamp (vidéo, WebView, stockage, haptique…)
sont inclus dans Expo Go : rien à compiler.

**Problèmes fréquents**

- « Project is incompatible with this version of Expo Go » : mettez Expo Go à jour.
  Expo Go ne prend en charge que la dernière version d'Expo (le projet utilise le SDK 58).
- Le QR code ne mène nulle part : relancez avec `--tunnel`.
- Pour recharger l'app : secouez l'iPhone, puis **Reload**.

---

## 2. Web app (PWA) via GitHub Pages

Gratuit, sans compte Apple. L'app est publiée sur le web et s'installe sur l'écran
d'accueil.

### 2.1 Activer GitHub Pages (une seule fois)

1. Sur la page du dépôt : **Settings > Pages**.
2. **Build and deployment > Source** : choisissez **GitHub Actions**.

### 2.2 Publier

Le workflow `.github/workflows/web.yml` (« Web (GitHub Pages) ») se lance à chaque
envoi sur la branche `main`. Il installe les dépendances, lance les tests et la
vérification des types, exporte la version web et la publie.

- Pour le lancer à la main : onglet **Actions > Web (GitHub Pages) > Run workflow**.
- Après 3 à 5 minutes, l'adresse apparaît dans le résumé du workflow et dans
  **Settings > Pages** : `https://<votre-compte>.github.io/contrechamp/`.

Si le déploiement est refusé avec un message sur l'environnement `github-pages`, vérifiez
dans **Settings > Environments > github-pages** que la branche `main` est autorisée.

### 2.3 Installer sur l'iPhone

1. Ouvrez l'adresse dans **Safari** (ou, depuis iOS 16.4, un autre navigateur qui
   propose « Sur l'écran d'accueil » dans son menu Partager).
2. Touchez **Partager** (le carré avec une flèche), puis **Sur l'écran d'accueil**,
   puis **Ajouter**.
3. Ouvrez Contrechamp depuis son icône : plein écran, sans barre d'adresse.

Vos avis et réglages sont stockés dans le navigateur de l'iPhone. La lecture
automatique démarre son coupé (règle de Safari) : touchez le bouton son.

---

## 3. App native via EAS Build et TestFlight

L'app est compilée dans le cloud par Expo (EAS) : **aucun Mac n'est nécessaire**.

### 3.1 Prérequis (une seule fois)

1. **Apple Developer Program** : inscription sur
   [developer.apple.com/programs](https://developer.apple.com/programs/) avec votre
   identifiant Apple (99 € par an ; validation de quelques heures à deux jours).
2. **Compte Expo** gratuit sur [expo.dev](https://expo.dev/signup).
3. **Node.js 22** et le projet installé (`npm install`), comme en section 1.
4. L'outil EAS :

   ```bash
   npm install -g eas-cli
   eas login
   ```

   (Sans installation globale : remplacez `eas` par `npx eas-cli@latest` dans toutes les
   commandes.)

### 3.2 Configurer le projet

1. **Identifiant de l'app** : `app.json` contient `"bundleIdentifier": "app.contrechamp.ios"`.
   Cet identifiant doit être unique sur tout l'App Store. S'il est déjà pris, remplacez-le
   par le vôtre (par exemple `com.votrenom.contrechamp`) **avant la première
   compilation**, puis ne le changez plus.
2. Reliez le projet à votre compte Expo :

   ```bash
   eas init
   ```

   La commande ajoute un identifiant de projet (`extra.eas.projectId`) à `app.json`. Si
   elle demande de l'ajouter vous-même (le projet a aussi un `app.config.ts`), copiez dans
   `app.json`, à l'intérieur de `"expo"` :

   ```json
   "extra": { "eas": { "projectId": "l-identifiant-affiché" } }
   ```

3. `eas build:configure` : le fichier `eas.json` existe déjà, la commande le conserve.
   Choisissez **iOS** si elle demande une plateforme.
4. **Adresse du contenu réel** : dans `eas.json`, renseignez `EXPO_PUBLIC_CONTENT_URL`
   pour les profils `preview` et `production`, avec l'adresse publiée par GitHub Pages :

   ```json
   "env": { "EXPO_PUBLIC_CONTENT_URL": "https://<votre-compte>.github.io/contrechamp/content.json" }
   ```

   Laissée vide, l'app native affiche la démonstration ; l'adresse peut aussi être saisie
   plus tard dans l'app (**Transparence > Réglages > Adresse des données**).

Les profils de `eas.json` :

| Profil | Usage | Distribution |
|---|---|---|
| `development` | Compilation pour le simulateur iOS (Mac avec Xcode). Rarement utile ici : Expo Go suffit pour développer. | Interne |
| `preview` | Installation directe sur vos propres iPhone enregistrés, sans TestFlight. | Interne (ad hoc) |
| `production` | Envoi sur App Store Connect, puis TestFlight ou App Store. Numéro de build incrémenté automatiquement. | App Store |

### 3.3 Option A : installation directe (profil `preview`)

1. Enregistrez votre iPhone (une fois par appareil) :

   ```bash
   eas device:create
   ```

   Ouvrez le lien obtenu **sur l'iPhone**, installez le profil proposé
   (Réglages > Profil téléchargé).
2. Compilez :

   ```bash
   eas build -p ios --profile preview
   ```

   À la première compilation, EAS demande de vous connecter à votre compte Apple et crée
   lui-même les certificats : répondez **Yes** aux propositions par défaut.
3. Au bout de 10 à 20 minutes, EAS affiche un lien et un QR code. Ouvrez-le sur l'iPhone
   et touchez **Install**.
4. Depuis iOS 16, activez le **mode développeur** si l'iPhone le demande :
   Réglages > Confidentialité et sécurité > Mode développeur.

### 3.4 Option B : TestFlight (profil `production`)

1. Compilez :

   ```bash
   eas build -p ios --profile production
   ```

2. Envoyez la compilation à Apple :

   ```bash
   eas submit -p ios --latest
   ```

   La première fois, EAS demande vos identifiants Apple et crée l'app dans
   **App Store Connect** (nom « Contrechamp » ; si ce nom est déjà pris sur l'App Store,
   choisissez-en un proche). Vous pouvez ensuite renseigner `appleId`, `ascAppId` et
   `appleTeamId` dans la section `submit.production.ios` de `eas.json` pour ne plus
   avoir à répondre.
3. Sur [appstoreconnect.apple.com](https://appstoreconnect.apple.com) > **Apps >
   Contrechamp > TestFlight** : la compilation apparaît après 5 à 30 minutes de
   traitement. La question sur le chiffrement est déjà réglée
   (`ITSAppUsesNonExemptEncryption: false` dans `app.json`).
4. Dans **Internal Testing**, créez un groupe et ajoutez-vous (ainsi que, si vous le
   souhaitez, jusqu'à 100 membres de votre équipe App Store Connect).
5. Sur l'iPhone, installez **TestFlight** depuis l'App Store, ouvrez l'invitation reçue
   par e-mail et touchez **Installer**.

Une compilation TestFlight reste installable 90 jours. Pour une nouvelle version :
reprenez les étapes 1 et 2. Une publication sur l'App Store public passe par la
vérification d'Apple (fiche, captures d'écran, règles sur les contenus politiques).

---

## 4. Publier le contenu réel

Sans contenu publié, toutes les versions affichent le jeu de démonstration (candidats
fictifs). Le contenu réel est le fichier `public/content.json`, produit par le pipeline
(`pipeline/README.md`).

### 4.1 Secrets GitHub

Sur la page du dépôt : **Settings > Secrets and variables > Actions > New repository
secret**. Ajoutez :

| Secret | Obligatoire | Où l'obtenir |
|---|---|---|
| `YOUTUBE_API_KEY` | Oui, pour la recherche automatique | Console Google Cloud : créer un projet, activer « YouTube Data API v3 », **Identifiants > Créer des identifiants > Clé API** (gratuit). |
| `ANTHROPIC_API_KEY` | Oui, pour la recherche automatique | [console.anthropic.com](https://console.anthropic.com) > **API Keys** (payant, environ 25 à 45 $ par passage complet). |
| `META_OEMBED_TOKEN` | Non | Jeton d'application Meta, pour les titres et miniatures Instagram et Facebook. |
| `CONTRECHAMP_TRANSCRIPT_PROXY` | Non | Proxy HTTP(S), si YouTube bloque les sous-titres depuis GitHub. |

Sans les deux premiers, le workflow publie seulement les extraits ajoutés à la main dans
`pipeline/config/manual_clips.yaml`.

### 4.2 Lancer la mise à jour

- Automatique : chaque lundi matin (workflow « Contenu (pipeline) »).
- À la main : **Actions > Contenu (pipeline) > Run workflow**.

Le workflow enregistre `public/content.json` dans le dépôt ; à la fin, le workflow
« Web (GitHub Pages) » republie le site. La web app et l'app native (si
`EXPO_PUBLIC_CONTENT_URL` pointe vers `https://<votre-compte>.github.io/contrechamp/content.json`)
chargent alors le nouveau contenu à leur prochaine ouverture, sans recompilation.

Si le workflow échoue au moment de publier (« Permission denied »), allez dans
**Settings > Actions > General > Workflow permissions** et choisissez
**Read and write permissions**.

### 4.3 Relire et compléter

- Vidéos TikTok, Instagram, Facebook : `pipeline/config/manual_clips.yaml`.
- Relecture (retirer « Non vérifié », corriger un résumé, écarter un extrait) :
  `pipeline/config/reviews.yaml`.
- Liste des candidats : `pipeline/config/candidates.yaml`, à remplacer par la liste
  officielle du Conseil constitutionnel en mars 2027 (voir `docs/candidats-sources.md`).

Chaque modification envoyée sur `main` republie le site.
