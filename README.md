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
| `pnpm build` | Construit le front dans `apps/web/dist` |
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
