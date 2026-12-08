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
| `pnpm lint` | Vérifie le lint et le formatage (Biome) |
| `pnpm format` | Corrige le formatage et les imports |
| `pnpm typecheck` | Vérifie les types de tous les packages |
| `pnpm test` | Lance les tests de tous les packages (Vitest) et ceux de `scripts` (`node --test`) |

## Structure

| Dossier | Contenu |
| --- | --- |
| `apps/web` | Front React et Vite |
| `packages/core` | Types et logique métier partagés |
| `packages/pipeline` | Génération des données statiques à partir du GTFS |
| `scripts` | Sonde du flux d'alertes trafic |
| `docs/adr` | Décisions d'architecture |
| `docs/design` | Direction visuelle |

Le vocabulaire du domaine est défini dans [GLOSSARY.md](GLOSSARY.md).

## Données

Les horaires et le temps réel proviennent du jeu de données [Réseau urbain Astuce](https://transport.data.gouv.fr/datasets/donnees-statiques-et-temps-reel-du-reseau-astuce-metropole-rouen-normandie), publié par la Métropole Rouen Normandie sous Licence Ouverte v2.

## Sonde des alertes trafic

Le flux GTFS-RT ServiceAlerts répond 204, sans contenu, depuis le 8 décembre 2026 (voir #31). Le workflow `Sonde alertes trafic` le relève chaque jour à 6 h 17 UTC, ou à la demande depuis l'onglet Actions.

- 204, corps vide ou aucune entité : le résumé du run consigne « aucune alerte ».
- Corps non vide : le fichier brut est joint au run (artefact `service-alerts`). S'il contient au moins une entité, la sonde commente #31, une seule fois.
- Flux injoignable ou erreur HTTP après 3 nouvelles tentatives, ou corps qui n'est pas du GTFS-RT : le run échoue et GitHub prévient par e-mail.

En local, `bash scripts/probe-alerts.sh` affiche le résultat sans commenter l'issue.
