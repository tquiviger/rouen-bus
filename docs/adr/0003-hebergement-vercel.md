---
status: accepted
date: 2026-12-08
---

# Héberger l'app sur Vercel

## Contexte et problème

Il faut héberger le front statique, les données générées chaque nuit et la fonction temps réel. C'est un projet personnel, non commercial. Les données sont publiques (Licence Ouverte v2) : aucune contrainte de localisation ne s'applique.

## Options envisagées

- Vercel, plan Hobby.
- Cloudflare Pages et Workers.
- Scaleway : conteneur serverless et stockage objet.

## Décision

Option retenue : « Vercel », parce qu'il sert un build Vite et des fonctions Node 26 dans le même projet, avec un déploiement de prévisualisation par pull request, sans configuration.

Les fonctions tournent en région cdg1 (Paris), au plus près des flux Cityway. Le rafraîchissement quotidien passe par un deploy hook, appelé vers 5 h par un workflow GitHub Actions planifié. Le build télécharge le GTFS du jour.

Cloudflare impose un runtime Workers qui n'est pas Node, ce qui complique le décodage protobuf. Scaleway demande de câbler soi-même le CDN, le stockage et les déploiements de prévisualisation.

### Conséquences

- Positif : hébergement gratuit pour un usage non commercial.
- Positif : chaque pull request a son URL de prévisualisation.
- Négatif : le plan Hobby interdit l'usage commercial. Il faudra passer au plan Pro si cela change.
- Négatif : la fonction temps réel dépend du format des Vercel Functions. La logique reste dans `packages/core` pour limiter le coût d'un changement d'hébergeur.
