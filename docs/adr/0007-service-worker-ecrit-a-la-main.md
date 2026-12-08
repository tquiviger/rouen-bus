---
status: proposed
date: 2026-12-08
---

# Écrire le service worker à la main, sans Workbox

## Contexte et problème

L'app doit s'ouvrir et montrer les horaires des favoris sans réseau (#33). Il faut un service worker qui précache le shell de l'app et sert une copie hors ligne des données. Les données changent d'URL chaque jour sans changer de nom, et la liste des fichiers à garder dépend des favoris, stockés dans le stockage local que le service worker ne peut pas lire.

## Options envisagées

- Service worker écrit à la main en TypeScript, compilé par Vite, avec un petit plugin qui y inscrit la liste des fichiers du build.
- vite-plugin-pwa en mode `injectManifest`, avec les modules Workbox (licence MIT).
- vite-plugin-pwa en mode `generateSW`, configuré par des règles Workbox.

## Décision

Option retenue : « service worker écrit à la main », parce que Workbox ne couvre que le précache et la route de navigation. La partie propre au projet reste à écrire dans tous les cas : réseau d'abord avec délai, repli sur une copie versionnée par date des données, remplie par la page selon les favoris.

Le mode `generateSW` ne sait pas exprimer cette copie pilotée par la page. vite-plugin-pwa suit les versions majeures de Vite avec retard, alors que le projet est déjà en Vite 8. Il génère aussi un manifeste qui existe déjà.

### Conséquences

- Positif : aucune dépendance ajoutée, et pas de blocage lors d'une montée de version de Vite.
- Positif : toute la logique de routage est une fonction pure testée par Vitest.
- Négatif : la révision des fichiers précachés, le nettoyage des anciens caches et la mise à jour sont à notre charge et à tester.
- Négatif : à revoir si le service worker gagne des fonctions que Workbox fournit déjà, comme la synchronisation en arrière-plan.
