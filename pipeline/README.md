# Pipeline de contenu Contrechamp

Ce dossier produit `public/content.json`, le fichier lu par l'application, à partir de
vidéos publiques des candidats à l'élection présidentielle de 2027 : discours, interviews,
débats, comptes officiels. Il produit aussi un rapport d'équilibre et de traçabilité,
`pipeline/out/report.md`.

Le fichier suit le schéma `shared/content.schema.json` (miroir de `src/types/content.ts`).
L'application ne fait aucun classement : elle ordonne questions et candidats selon les
règles publiques de `docs/ARCHITECTURE.md` §1.1.

## Étapes

| Étape | Commande | Ce qu'elle fait |
|---|---|---|
| Découverte | `discover` | YouTube Data API v3 : vidéos récentes des chaînes officielles des candidats et des chaînes de `config/media.yaml` qui citent le candidat. |
| Transcriptions | `transcripts` | Sous-titres français horodatés (`youtube-transcript-api`, repli `yt-dlp`). |
| Segmentation | `segment` | Claude repère les passages (20 s à 2 min 30) où **le candidat lui-même** exprime une idée précise : bornes, résumé attribué, citation verbatim, thème, question, position. |
| Rapprochement | `match` | Claude regroupe les extraits de tous les candidats sous des questions neutres communes (identifiants stables d'une semaine à l'autre), puis cherche activement la réponse des autres candidats dans leurs transcriptions (contrechamps). |
| Audit | `audit` | Second passage de Claude sur chaque question, contexte, résumé et position : il repère les termes chargés, les cadrages déséquilibrés, les attributions manquantes et les noms dans les positions, puis il corrige. Chaque correction est consignée dans le rapport. |
| Construction | `build` | Fusionne avec le contenu précédent, les extraits manuels et les relectures, valide le résultat contre le schéma, puis écrit `public/content.json` et le rapport. |

`run` enchaîne toutes les étapes. Chaque étape enregistre son résultat dans
`pipeline/out/work/state.json`, ce qui permet de relancer une étape seule.

## Garde-fous de neutralité

- **Mêmes règles pour tous** : même fenêtre de recherche, mêmes plafonds de vidéos et
  d'extraits, même liste de médias, mêmes consignes données au modèle. Les candidats sont
  traités dans l'ordre alphabétique de leur identifiant. Si le quota YouTube est limité,
  la profondeur de recherche est réduite de la même façon pour tous.
- **Aucune mesure de popularité** : les recherches YouTube sont triées par date
  (`order=date`). Le pipeline ne demande jamais les vues, les likes ni les commentaires.
- **Une position par candidat et par question**, avec au plus 3 extraits, les plus
  récents d'abord. Le budget de recherche des contrechamps est réparti tour par tour
  entre les candidats.
- **Attribution vérifiée** : le modèle doit confirmer que c'est le candidat qui parle, et
  non un journaliste ou un autre invité. La citation doit se retrouver dans la
  transcription à l'intérieur des bornes. Les bornes sont alignées sur les sous-titres et
  la durée est contrôlée. Un extrait qui ne passe pas ces contrôles est écarté (voir
  `out/work/segments_rejected.json`).
- **Résumés factuels**, à la 3e personne et attribués, sans adjectif évaluatif ni
  vérification des faits. Les positions (`stance`) ne contiennent pas de nom propre, pour
  que le test à l'aveugle reste possible.
- **Audit de neutralité** systématique, journalisé dans le rapport.
- **Transparence** : les extraits automatiques portent `verified: false` (badge « non
  vérifié » dans l'app) jusqu'à leur relecture par une personne.
- Le rapport présente la couverture de chaque candidat (questions, extraits, durée, part
  vérifiée) et signale les déséquilibres. Ces mesures n'influencent jamais l'ordre
  d'affichage.

## Installation

Python 3.11 ou plus récent.

```bash
cd pipeline
python3 -m venv .venv
. .venv/bin/activate
pip install -e ".[dev,ytdlp]"     # ytdlp : repli facultatif pour les sous-titres
```

### Clés

- **YouTube Data API v3** (gratuite, 10 000 unités par jour) : dans la console Google
  Cloud, créez un projet, activez « YouTube Data API v3 », puis créez une clé d'API
  (Identifiants > Créer des identifiants > Clé API). Exportez-la ensuite :
  `export YOUTUBE_API_KEY=...`.
- **Claude (Anthropic)** : `ant auth login` (connexion par navigateur à la Claude
  Console ; aucune clé à créer). Sinon, `export ANTHROPIC_API_KEY=...`. Le client du SDK
  trouve l'une ou l'autre automatiquement.
- Facultatif : `META_OEMBED_TOKEN` (jeton d'application Meta) pour récupérer le titre et la
  miniature des liens Instagram et Facebook. TikTok ne demande aucune clé.
- Facultatif : `CONTRECHAMP_TRANSCRIPT_PROXY` (URL d'un proxy HTTP(S)) si YouTube bloque
  les transcriptions.

## Commandes

```bash
python -m contrechamp_pipeline run                     # toutes les étapes
python -m contrechamp_pipeline run --manual-only       # sans aucune clé : extraits manuels seulement
python -m contrechamp_pipeline run --dry-run           # aucun appel Claude ni réseau : caches seulement
python -m contrechamp_pipeline discover --since 2026-11-01
python -m contrechamp_pipeline transcripts
python -m contrechamp_pipeline segment --candidates prenom-nom,autre-candidat
python -m contrechamp_pipeline match
python -m contrechamp_pipeline audit
python -m contrechamp_pipeline build --out /tmp/content.json
```

Options communes :

- `--candidates id1,id2` : limite le passage à certains candidats ;
- `--since YYYY-MM-DD` : début de la fenêtre de recherche ;
- `--out PATH` : fichier produit ;
- `--report PATH` : emplacement du rapport ;
- `--fresh` : ignore le `public/content.json` précédent ;
- `--previous PATH` : utilise un autre fichier comme contenu précédent ;
- `--no-oembed` : n'interroge pas oEmbed ;
- `--allow-empty` : écrit le fichier même s'il ne contient aucune question ;
- `-v` : journal détaillé.

Notes :

- Avec `--manual-only`, le pipeline n'appelle aucune API à clé. Il fusionne
  `config/manual_clips.yaml` avec le contenu précédent (sauf avec `--fresh`).
- Avec `--dry-run`, le fichier produit va par défaut dans
  `out/content.dry-run.json`.
- Sans `--allow-empty`, un résultat sans aucune question n'écrase jamais
  `public/content.json`, pour que l'app garde son contenu de démonstration.

Les réponses YouTube, les transcriptions et les réponses de Claude sont mises en cache
dans `pipeline/.cache/` (non versionné). Une relance sur les mêmes données ne coûte donc
rien.

Réglages : `config/settings.yaml` (fenêtre, plafonds, modèle, effort, concurrence…).
Formats documentés : `config/candidates.example.yaml`, `config/media.example.yaml`.

## Utilisation de l'API Claude

- Modèle : `claude-opus-5-5`, réglable. Le paramètre `thinking` n'est pas envoyé : la
  réflexion est adaptative par défaut sur ce modèle. L'effort est fixé explicitement
  (`output_config.effort`, `medium` par défaut).
- Sorties structurées validées par Pydantic : `messages.parse(..., output_format=...)`.
- Cache de prompt : les consignes et la taxonomie des thèmes sont mises en cache ; la
  transcription est envoyée dans le message utilisateur.
- Un refus du modèle (`stop_reason: refusal`) fait ignorer l'élément, avec une trace dans
  le rapport. Une réponse tronquée (`max_tokens`) entraîne un nouvel essai sur un morceau
  plus petit.
- Repli côté serveur en cas de refus : `server-side-fallback-2026-07-01` avec
  `fallbacks: "default"`. Désactivable avec `server_side_fallbacks: false`. Si l'API
  refuse l'option, le pipeline la désactive automatiquement pour la suite du passage.

## Coût estimé par passage complet

Tarifs de `claude-opus-5-5` : 4 $ par million de jetons en entrée, 20 $ par million en
sortie, 0,20 $ par million en lecture de cache.

Hypothèse : environ 30 candidats actifs, 8 vidéos par candidat, effort `medium`.

| Étape | Appels | Coût indicatif |
|---|---|---|
| Segmentation | ~300 | 15 à 25 $ |
| Rapprochement | ~20 | ~2 $ |
| Contrechamps | ≤ 300 (`fill_max_calls`) | 8 à 15 $ |
| Audit | ~25 | ~2 $ |
| **Total** | | **≈ 25 à 45 $** |

Le coût réel de chaque passage (jetons et dollars) figure dans `out/report.md`. Pour
réduire la facture :

- `effort: low` ;
- `fill_max_calls` plus bas ;
- `max_videos_per_candidate` plus bas ;
- `--candidates` pour un passage partiel.

Quota YouTube en mode `global` : environ 100 unités par page de recherche et par
candidat. Avec 2 pages, cela fait environ 6 500 unités par passage, sous le quota gratuit
quotidien.

## Limites connues

- **TikTok, Instagram, Facebook** : ces plateformes n'offrent pas d'API publique de
  recherche. Leurs vidéos sont ajoutées à la main dans `config/manual_clips.yaml`.
- **Transcriptions bloquées** : YouTube bloque souvent les requêtes de transcription
  venant d'IP de clouds (GitHub Actions…). Le rapport l'indique. Dans ce cas, lancez
  `python -m contrechamp_pipeline transcripts` en local : le cache est ensuite réutilisé.
  Vous pouvez aussi définir `CONTRECHAMP_TRANSCRIPT_PROXY`. Une vidéo sans sous-titres
  français n'est pas analysée.
- La recherche par nom peut manquer des vidéos (titre sans le nom) ou en trouver
  d'autres (homonymes). Les extraits restent « non vérifiés » tant qu'une personne ne les
  a pas relus.
- La liste des candidats n'est pas officielle tant que le Conseil constitutionnel n'a pas
  publié la sienne. Le fichier produit l'indique dans `meta.notices`.
- Le format d'image d'une vidéo YouTube n'est pas fourni par l'API. Les Shorts sont
  repérés par `#shorts` dans le titre ou la description ; sinon, le pipeline suppose du 16:9.

## Relire les extraits (`config/reviews.yaml`)

Chaque extrait a un identifiant stable (champ `id` du clip, par exemple
`yt-AbCdEfGhIjK-754`). Une fois la vidéo regardée :

```yaml
reviews:
  yt-AbCdEfGhIjK-754:
    verified: true               # retire le badge « non vérifié »
    summary: "Elle propose …"    # facultatif : résumé corrigé
    start: "12:30"               # facultatif : bornes corrigées
    end: "13:45"
  yt-ZyXwVuTsRqP-120:
    rejected: true               # retire l'extrait (mauvaise attribution, hors sujet…)
    note: "C'est le journaliste qui parle."
```

Puis `python -m contrechamp_pipeline build`. Aucun appel d'API n'est nécessaire.

## Ajouter des extraits manuels (`config/manual_clips.yaml`)

```yaml
clips:
  - url: https://www.tiktok.com/@compte/video/7400000000000000000
    candidate: prenom-nom                 # id de config/candidates.yaml
    topic_id: age-legal-retraite          # question existante…
    # topic_hint: "Quel âge légal de départ à la retraite ?"   # …ou nouvelle question
    # theme: retraites                                        # (avec topic_hint)
    start: "0:05"
    end: "1:10"
    summary: "Il propose de …"            # 3e personne, attribué, sans adjectif évaluatif
    stance: "Ramener l'âge légal à 62 ans."  # sans nom propre ; requis pour une première position
    sourceName: "Compte TikTok officiel"
    sourceType: official                  # official | interview | debate | speech | program | other
    publishedAt: "2026-12-10"
    verified: true
```

URLs reconnues :

- YouTube : `watch`, `youtu.be`, `shorts`, `live`, `embed` ;
- TikTok : `/@compte/video/<id>`. Pour un lien court `vm.tiktok.com`, le pipeline suit la
  redirection si le réseau le permet ;
- Instagram : `/reel/`, `/p/`, `/tv/` ;
- Facebook : `/videos/`, `/reel/`, `watch?v=`, `fb.watch` ;
- fichiers `.mp4` et `.m3u8`.

Pour une citation écrite sans vidéo, donnez une URL https de la source et le champ
`text`. Les extraits manuels écartés, avec la raison, sont listés dans le rapport.

## Tests

```bash
cd pipeline && .venv/bin/pytest -q
```

Les tests n'utilisent ni le réseau ni l'API réelle : `httpx` est simulé avec `respx` et
le client Anthropic par un faux client. Ils utilisent des candidats fictifs
(`tests/fixtures/`).

## Automatisation

`.github/workflows/content.yml` lance le pipeline chaque lundi, ou à la demande, avec les
secrets `ANTHROPIC_API_KEY` et `YOUTUBE_API_KEY`. Si l'un des deux manque, il passe en mode
`--manual-only` et le signale. Il publie ensuite `public/content.json` et
`pipeline/out/report.md` s'ils ont changé.
