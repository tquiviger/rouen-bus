---
status: accepted
date: 2026-12-08
---

# Écrire tout le projet en TypeScript dans un monorepo pnpm

## Contexte et problème

Le projet a trois parties : le pipeline qui transforme le GTFS en JSON, la fonction temps réel et le front. Les trois manipulent les mêmes formats de données. Il faut choisir les langages et l'organisation du code.

## Options envisagées

- TypeScript partout, dans un monorepo pnpm (React et Vite pour le front).
- Python (uv) pour le pipeline et la fonction temps réel, TypeScript pour le front.
- Next.js pour le front et les fonctions, sans monorepo.

## Décision

Option retenue : « TypeScript partout en monorepo pnpm », parce que le pipeline, la fonction et le front partagent alors les mêmes types pour les formats JSON, avec une seule chaîne d'outils.

Organisation : `apps/web` pour le front, `packages/pipeline` pour la génération des données, `packages/core` pour les types et la logique métier partagés. Outils : Node 26, Biome pour le lint et le formatage, Vitest pour les tests.

Python aurait offert de meilleures bibliothèques de traitement de données, mais 36 Mo de CSV se traitent en quelques secondes en Node. Next.js est écarté par l'ADR 0001.

### Conséquences

- Positif : un changement de format de données casse la compilation partout où il a un impact.
- Positif : un seul gestionnaire de paquets, un seul lint, un seul outil de test.
- Positif : les fonctions Node démarrent vite sur Vercel.
- Négatif : pas de bibliothèque de type pandas ou polars pour explorer les données.
