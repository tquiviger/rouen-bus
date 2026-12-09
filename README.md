# rouen bus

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
| `pnpm dev` | Lance le front en local |
| `pnpm build` | Construit le front dans `apps/web/dist`, avec les données déjà générées |
| `pnpm build:prod` | Build de production : `data:fetch`, puis `data:build`, puis `build`. S'arrête à la première erreur |
| `pnpm data:fetch` | Télécharge et décompresse le GTFS du jour dans `packages/pipeline/.cache/gtfs` |
| `pnpm data:build` | Génère les données statiques du front dans `apps/web/public/data` (ignoré par Git), à partir du GTFS en cache, après `pnpm data:fetch` |
| `pnpm data:communes` | Régénère les contours communaux versionnés (`packages/pipeline/data/communes.geojson`), après `pnpm data:fetch` |
| `pnpm lint` | Vérifie le lint et le formatage (Biome) |
| `pnpm format` | Corrige le formatage et les imports |
| `pnpm typecheck` | Vérifie les types de tous les packages |
| `pnpm test` | Lance les tests de tous les packages (Vitest) |

## Structure

| Dossier | Contenu |
| --- | --- |
| `apps/web` | Front React et Vite |
| `packages/core` | Types et logique métier partagés |
| `packages/pipeline` | Génération des données statiques à partir du GTFS |
| `docs/adr` | Décisions d'architecture |
| `docs/design` | Direction visuelle |

Le vocabulaire du domaine est défini dans [GLOSSARY.md](GLOSSARY.md).

## Données

Les horaires et le temps réel proviennent du jeu de données [Réseau urbain Astuce](https://transport.data.gouv.fr/datasets/donnees-statiques-et-temps-reel-du-reseau-astuce-metropole-rouen-normandie), publié par la Métropole Rouen Normandie sous Licence Ouverte v2.

Les contours des communes viennent de [geo.api.gouv.fr](https://geo.api.gouv.fr) (IGN, Licence Ouverte). Ils sont simplifiés et versionnés : le build n'appelle pas le réseau pour situer les arrêts. À régénérer avec `pnpm data:communes` si une zone d'arrêt tombe hors des contours (sa commune vaut alors `null`).

## Rafraîchissement quotidien

Vercel construit la production avec `pnpm build:prod` : chaque déploiement télécharge le GTFS du jour et régénère les données. La CI des pull requests lance seulement `pnpm build`, sans appel réseau.

Conséquence assumée : tout déploiement de `main`, correctif du front compris, dépend du portail open data. Si le GTFS est indisponible, le déploiement échoue et la version précédente reste en ligne. Il suffit de redéployer plus tard, depuis le tableau de bord Vercel ou par un lancement manuel du workflow.

Le workflow [`daily-refresh.yml`](.github/workflows/daily-refresh.yml) tourne chaque jour vers 5 h 07, heure de Paris, été comme hiver. Il lance d'abord `pnpm build:prod` sur GitHub Actions, en simple vérification : ce build n'est pas déployé. Il appelle ensuite le deploy hook Vercel (secret de dépôt `VERCEL_DEPLOY_HOOK_URL`), puis attend jusqu'à 20 min le statut de commit « Vercel » sur la tête de `main`.

Si le téléchargement ou la génération échoue, le build s'arrête en erreur et Vercel garde la version précédente en ligne. Le cache GTFS est remplacé d'un bloc : une extraction interrompue ne laisse pas de fichiers à moitié écrits.

Notifications :

- Échec du workflow (flux illisible, deploy hook refusé, statut Vercel en échec ou absent) : e-mail de GitHub au dernier auteur de la ligne `cron` du workflow.
- Échec d'un build Vercel : e-mail de Vercel si la notification « Deployment Failures » est active dans les réglages du compte Vercel.

Pour lancer un rafraîchissement à la main : onglet Actions, workflow « Rafraîchissement quotidien », bouton « Run workflow », ou `gh workflow run daily-refresh.yml`.

GitHub désactive les workflows planifiés d'un dépôt public après 60 jours sans activité ([documentation](https://docs.github.com/fr/actions/managing-workflow-runs-and-deployments/managing-workflow-runs/disabling-and-enabling-a-workflow)). Pour le réactiver : bouton « Enable workflow » dans l'onglet Actions, ou `gh workflow enable daily-refresh.yml`.
