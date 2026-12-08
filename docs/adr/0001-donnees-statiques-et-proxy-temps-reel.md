---
status: accepted
date: 2026-12-08
---

# Servir les horaires en fichiers statiques et le temps réel par un proxy

## Contexte et problème

L'app affiche les horaires théoriques et les prochains passages du réseau Astuce. Les horaires viennent d'un GTFS republié chaque nuit (5,5 Mo zippé, 610 000 horaires). Le temps réel vient de flux GTFS-RT qui ne renvoient pas d'en-têtes CORS : un navigateur ne peut pas les lire directement. Les données sont publiques et en lecture seule. Il faut une architecture rapide et peu coûteuse à maintenir.

## Options envisagées

- Fichiers statiques précalculés au build et servis par un CDN, plus une fonction serverless pour le temps réel.
- API FastAPI et base PostgreSQL alimentée chaque nuit.
- Application Next.js avec rendu serveur.

## Décision

Option retenue : « fichiers statiques et fonction temps réel », parce que les horaires ne changent qu'une fois par jour et que seul le temps réel demande un serveur.

Le build télécharge le GTFS et produit des JSON compacts : un index de recherche, un fichier par zone d'arrêt et un fichier par ligne. La recherche tourne dans le navigateur. Une fonction serverless lit les flux GTFS-RT, les garde en cache 20 s et renvoie les passages d'une seule zone d'arrêt.

L'API avec base de données demandait d'héberger et de maintenir un serveur et une base pour des données qui changent une fois par jour. Le rendu serveur de Next.js n'apporte que le référencement, que l'on peut obtenir plus tard en pré-générant les pages arrêt et ligne.

### Conséquences

- Positif : aucune base de données ni serveur permanent à maintenir.
- Positif : la recherche et les horaires théoriques répondent depuis le CDN, sans appel à une API.
- Positif : si le flux du jour est invalide, le build échoue et la version précédente reste en ligne.
- Négatif : chaque mise à jour des horaires passe par un nouveau déploiement.
- Négatif : la future recherche d'itinéraire demandera un moteur dédié, hébergé ailleurs.
