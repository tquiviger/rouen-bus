---
status: accepted
date: 2026-12-08
---

# Lire les flux temps réel dans un package dédié, avec pbf

## Contexte et problème

La fonction temps réel télécharge et décode trois flux GTFS-RT TripUpdates, un par exploitant. Le décodage demande une bibliothèque protobuf. L'ADR 0002 prévoit trois dossiers (`apps/web`, `packages/pipeline`, `packages/core`). L'ADR 0003 place la logique de la fonction dans `packages/core`. Or `packages/core` contient aussi le code du GTFS statique et sert au front. Il faut choisir où vit ce code et comment décoder le protobuf.

## Options envisagées

- Un package dédié `packages/realtime`, avec `pbf` et un lecteur écrit à la main.
- `packages/core`, avec `pbf` et un lecteur écrit à la main.
- Un package dédié, avec `gtfs-realtime-bindings` (code généré par protobufjs).

## Décision

Option retenue : « package dédié avec pbf », parce que la fonction n'embarque alors que le code du temps réel et une dépendance d'environ 80 Ko.

`packages/realtime` télécharge les flux, les décode et les garde en cache. Il n'importe aucun code du GTFS statique. `packages/core` reste sans entrée-sortie ni dépendance protobuf, donc léger pour le front.

Le décodage utilise `pbf` (Mapbox, licence BSD-3-Clause) et un lecteur écrit à la main pour les seuls champs utiles de `gtfs-realtime.proto`. `gtfs-realtime-bindings` dépend de protobufjs, qui pèse plusieurs mégaoctets et décode des champs que l'app n'utilise pas.

Cette décision précise la liste des packages de l'ADR 0002 et la conséquence de l'ADR 0003 sur `packages/core` : la logique de la fonction reste hors du format des Vercel Functions, dans `packages/realtime`.

### Conséquences

- Positif : la fonction reste petite et démarre vite.
- Positif : le front n'importe jamais de code protobuf.
- Négatif : un champ GTFS-RT supplémentaire demande d'étendre le lecteur à la main.
- Négatif : un quatrième package à maintenir.
