# Rouen Bus

Web app des horaires et des prochains passages du réseau de transports en commun de la Métropole Rouen Normandie. Projet personnel, non officiel.

## Prérequis

- Node 26 (version épinglée dans `.nvmrc`).
- pnpm 12, activé avec `corepack enable`.

## Installation

```sh
pnpm install
```

Aucune variable d'environnement n'est nécessaire pour l'instant.

## Commandes

| Commande | Rôle |
| --- | --- |
| `pnpm dev` | Lance le front en local, avec `GET /api/stops/{stopAreaId}/realtime` et `GET /api/lines/{lineId}/vehicles` branchés sur les vrais flux temps réel (après `pnpm data:build`) |
| `pnpm build` | Construit le front dans `apps/web/dist`, avec les données déjà générées |
| `pnpm build:prod` | Build de production : `data:fetch`, puis `data:build`, puis `build`. S'arrête à la première erreur |
| `pnpm data:fetch` | Télécharge et décompresse le GTFS du jour dans `packages/pipeline/.cache/gtfs` |
| `pnpm data:build` | Génère les données statiques du front et la correspondance zone d'arrêt vers quais de la fonction temps réel dans `apps/web/public/data` (ignoré par Git), à partir du GTFS en cache, après `pnpm data:fetch` |
| `pnpm data:communes` | Régénère les contours communaux versionnés (`packages/pipeline/data/communes.geojson`), après `pnpm data:fetch` |
| `pnpm lint` | Vérifie le lint et le formatage (Biome) |
| `pnpm format` | Corrige le formatage et les imports |
| `pnpm typecheck` | Vérifie les types de tous les packages et des fonctions `api` |
| `pnpm test` | Lance les tests de tous les packages (Vitest) et ceux de `scripts` (`node --test`) |
| `pnpm perf` | Vérifie le budget de performance : `perf:js` puis `perf:lighthouse`, après un build avec données |
| `pnpm perf:js` | Mesure le JS initial de chaque page dans `apps/web/dist` et échoue au-delà de 150 Ko gzip |
| `pnpm perf:lighthouse` | Lance Lighthouse CI sur `vite preview` (port 5178) et échoue sous un score de 95 |

## Structure

| Dossier | Contenu |
| --- | --- |
| `apps/web` | Front React et Vite |
| `packages/core` | Types et logique métier partagés |
| `packages/pipeline` | Génération des données statiques à partir du GTFS |
| `packages/realtime` | Lecture et décodage des flux temps réel (GTFS-RT), logique des fonctions temps réel |
| `api` | Fonctions Vercel : `GET /api/stops/{stopAreaId}/realtime`, `GET /api/lines/{lineId}/vehicles` |
| `scripts` | Sonde du flux d'alertes trafic |
| `docs/adr` | Décisions d'architecture |
| `docs/design` | Direction visuelle |

Le vocabulaire du domaine est défini dans [GLOSSARY.md](GLOSSARY.md).

## Données

Les horaires et le temps réel proviennent du jeu de données [Données statiques et temps réel du réseau Astuce](https://www.data.gouv.fr/datasets/donnees-statiques-et-temps-reel-du-reseau-astuce-metropole-rouen-normandie), publié par la Métropole Rouen Normandie sous [Licence Ouverte v2.0](https://www.data.gouv.fr/pages/legal/licences/etalab-2-0).

Le pied de page de l'app cite ces sources et leur licence, précise que l'app n'est pas officielle et date les données. `pnpm data:build` écrit `meta.json` : instant du build des données et période de validité du flux. Le build du front l'inline dans le JavaScript.

La date affichée (« Données récupérées le … ») est celle où le pipeline a téléchargé et construit les données, pas la date de publication du producteur : le GTFS n'en donne pas (`feed_version` est un numéro). Sans `meta.json` (`pnpm build` seul, en CI ou en local), le pied de page affiche « Date de mise à jour indisponible ».

Les contours des communes viennent de [geo.api.gouv.fr](https://geo.api.gouv.fr) (IGN, Licence Ouverte). Ils sont simplifiés et versionnés : le build n'appelle pas le réseau pour situer les arrêts. À régénérer avec `pnpm data:communes` si une zone d'arrêt tombe hors des contours (sa commune vaut alors `null`).

Le fond de l'onglet Carte vient d'[OpenFreeMap](https://openfreemap.org), sans clé ni quota (ADR 0006). Ses tuiles sont construites par [OpenMapTiles](https://openmaptiles.org) à partir des données d'[OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL). La carte affiche ces trois mentions dans son contrôle d'attribution.

## Icônes et partage

Le favicon (`apps/web/public/favicon.svg`) est écrit à la main. Les PNG de `apps/web/public` (apple-touch-icon, icônes du manifeste, image Open Graph) sont générés depuis `apps/web/icons` et versionnés. Après une modification des sources, lancer `apps/web/icons/generate.sh` (rsvg-convert, installé par `brew install librsvg`, et Google Chrome, ou un autre Chromium désigné par la variable `CHROME`), puis committer les PNG.

Sur Vercel, le build rend l'URL de l'image Open Graph absolue avec `VERCEL_PROJECT_PRODUCTION_URL`. Cette variable n'existe que si l'option « Automatically expose System Environment Variables » est cochée dans les réglages du projet Vercel (Settings, Environment Variables), ce qui est le cas par défaut. Sans elle, le build passe mais affiche un avertissement et l'image reste en chemin relatif.

## Hors ligne

Le build écrit un service worker à `/sw.js` (`apps/web/src/sw/`, ADR 0007). Il précache le shell de l'app : `index.html`, les fichiers de `/assets` et ceux de `public/` sauf `/data` et l'image Open Graph. Hors ligne, l'app s'ouvre sur toutes ses routes. Les écrans dont les données ne sont pas dans la copie hors ligne affichent « Connexion indisponible ». `pnpm dev` n'enregistre pas de service worker ; `pnpm preview` si. Pour repartir de zéro dans le navigateur : DevTools, Application, Storage, « Clear site data ».

## Budget de performance

Le budget vérifie trois seuils, en deux jobs de CI :

- Le job « Budget de JS initial » (workflow `ci.yml`) tourne sur chaque pull request et chaque push sur `main`, en parallèle des tests. Il construit le front sans données ni appel réseau, puis lance `pnpm perf:js`. Il dure environ une minute.
- Le job « Lighthouse » (workflow `lighthouse.yml`) tourne sur chaque push sur `main`. Sur une pull request, il ne tourne que si elle porte le label `lighthouse` : poser le label le lance, chaque nouveau commit le relance tant que le label reste. Il télécharge le GTFS du jour (trois tentatives), génère les données, construit le front et lance `pnpm perf:lighthouse`. Le GTFS téléchargé est mis en cache pour la journée (clé `gtfs-AAAA-MM-JJ`, date UTC) : les exécutions suivantes du même jour sautent le téléchargement.

Poser le label `lighthouse` sur une PR qui touche au rendu, au chargement des pages ou à l'accessibilité. Les seuils :

- JS initial de chaque page inférieur à 150 Ko gzip (`pnpm perf:js`). Le script lit le manifeste de Vite et compte l'entrée, la page chargée à la demande et leurs imports statiques. L'accueil compte la section des favoris. Un module chargé par `lazy` absent de `PAGES` (`apps/web/scripts/check-initial-js.ts`) fait échouer le script. Les modules chargés après une action de l'usager, comme MapLibre à l'ouverture de l'onglet Carte, vont dans `ON_DEMAND` : le script échoue si une page les charge à son ouverture.
- Score performance Lighthouse mobile d'au moins 95 sur l'accueil, la page arrêt Théâtre des Arts (`/arret/tcar-st-tarts`) et la page du Métro (`/ligne/tcar-90`), en médiane de 5 passages (`pnpm perf:lighthouse`, configuration dans `apps/web/lighthouserc.json`). Avant Lighthouse, le script vérifie que les données de cet arrêt et de cette ligne existent : s'il échoue, l'identifiant a disparu du GTFS et se remplace dans `lighthouserc.json`.
- Score accessibilité Lighthouse d'au moins 95 sur les mêmes pages (règles axe-core, issue #26).

`vite preview` n'a pas d'API temps réel : la page arrêt est mesurée en horaires théoriques. Les rapports Lighthouse sont publiés en artefact `lighthouse` du job « Lighthouse ». En CI, Chrome tourne avec `--no-sandbox` (bac à sable indisponible sur Ubuntu 24.04).

Le job « Lighthouse » dépend du portail open data et de runners partagés aux performances variables, et il est sauté sur la plupart des PR. Les deux jobs restent hors des contrôles requis de la protection de branche.

En local, avec Chrome installé :

```sh
pnpm data:fetch && pnpm data:build && pnpm build
pnpm perf
```

Les rapports HTML sont dans `apps/web/.lighthouseci/` (ignoré par Git).

## Rafraîchissement quotidien

Vercel construit la production avec `pnpm build:prod` : chaque déploiement télécharge le GTFS du jour et régénère les données. Le job principal de la CI lance seulement `pnpm build`, sans appel réseau. Seul le job « Lighthouse » télécharge le GTFS (voir plus haut).

Conséquence assumée : tout déploiement de `main`, correctif du front compris, dépend du portail open data. Si le GTFS est indisponible, le déploiement échoue et la version précédente reste en ligne. Il suffit de redéployer plus tard, depuis le tableau de bord Vercel ou par un lancement manuel du workflow.

Le workflow [`daily-refresh.yml`](.github/workflows/daily-refresh.yml) tourne chaque jour vers 5 h 07, heure de Paris, été comme hiver. Il lance d'abord `pnpm build:prod` sur GitHub Actions, en simple vérification : ce build n'est pas déployé. Il appelle ensuite le deploy hook Vercel (secret de dépôt `VERCEL_DEPLOY_HOOK_URL`), puis attend jusqu'à 20 min le statut de commit « Vercel » sur la tête de `main`.

Si le téléchargement ou la génération échoue, le build s'arrête en erreur et Vercel garde la version précédente en ligne. Le cache GTFS est remplacé d'un bloc : une extraction interrompue ne laisse pas de fichiers à moitié écrits.

## Contrôles du flux

`pnpm data:build` contrôle le GTFS avant d'écrire le moindre fichier. Un flux tronqué ou périmé fait échouer le build, et les données en place restent intactes. Le build échoue dans trois cas :

- Moins de 65 lignes, 650 zones d'arrêt, 14 000 trajets ou 365 000 horaires. Ces minimums valent environ 60 % du flux de décembre 2026. Ils sont dans `FEED_MINIMUMS` (`packages/pipeline/src/feed-checks.ts`), à relever si le réseau change durablement.
- La période de validité de `feed_info.txt` a pris fin, à la date du jour heure de Paris. Sans `feed_end_date`, la fin est la dernière date où circule un trajet. Un flux publié avant le début de sa période passe.
- Aucun trajet ne circule dans les 7 jours à partir d'aujourd'hui, par exemple sans `calendar.txt` ni `calendar_dates.txt`. Le message donne alors le nombre de trajets sans aucune date de service. Un seul jour sans service, comme le 1er mai, passe.

Un `feed_info.txt` dont la fin précède le début est rejeté comme mal formé.

Le build affiche un rapport : lignes, zones d'arrêt, trajets, horaires, période de validité et dates de service. En cas de rejet, le message d'erreur liste les contrôles en échec et reprend ce rapport.

Le build avertit sans échouer quand la fin de validité ou le dernier trajet tombe dans moins de 7 jours. Sous GitHub Actions, l'avertissement devient une annotation `::warning::`, visible dans le résumé du workflow quotidien.

Notifications :

- Échec du workflow (flux illisible, deploy hook refusé, statut Vercel en échec ou absent) : e-mail de GitHub au dernier auteur de la ligne `cron` du workflow.
- Échec d'un build Vercel : e-mail de Vercel si la notification « Deployment Failures » est active dans les réglages du compte Vercel.

Pour lancer un rafraîchissement à la main : onglet Actions, workflow « Rafraîchissement quotidien », bouton « Run workflow », ou `gh workflow run daily-refresh.yml`.

GitHub désactive les workflows planifiés d'un dépôt public après 60 jours sans activité ([documentation](https://docs.github.com/fr/actions/managing-workflow-runs-and-deployments/managing-workflow-runs/disabling-and-enabling-a-workflow)). Pour le réactiver : bouton « Enable workflow » dans l'onglet Actions, ou `gh workflow enable daily-refresh.yml`.
Les horaires et le temps réel proviennent du jeu de données [Réseau urbain Astuce](https://transport.data.gouv.fr/datasets/donnees-statiques-et-temps-reel-du-reseau-astuce-metropole-rouen-normandie), publié par la Métropole Rouen Normandie sous Licence Ouverte v2.

## Sonde des alertes trafic

Le flux GTFS-RT ServiceAlerts répond 204, sans contenu, depuis le 8 décembre 2026 (voir #31). Le workflow `Sonde alertes trafic` le relève chaque jour à 6 h 17 UTC, ou à la demande depuis l'onglet Actions.

- 204, corps vide ou aucune entité : le résumé du run consigne « aucune alerte ».
- Corps non vide : le fichier brut est joint au run (artefact `service-alerts`). S'il contient au moins une entité, la sonde commente #31, une seule fois.
- Flux injoignable ou erreur HTTP après 3 nouvelles tentatives, ou corps qui n'est pas du GTFS-RT : le run échoue et GitHub prévient par e-mail.

En local, `bash scripts/probe-alerts.sh` affiche le résultat sans commenter l'issue.
