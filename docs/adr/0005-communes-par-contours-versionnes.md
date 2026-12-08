---
status: accepted
date: 2026-12-08
---

# Situer les zones d'arrêt dans leur commune avec des contours versionnés

## Contexte et problème

Le GTFS ne donne pas la commune des zones d'arrêt. Elle sert à distinguer les homonymes, comme les deux « Collège Charcot » d'Oissel-sur-Seine et du Trait. Le build doit rester reproductible et ne pas dépendre d'un service tiers à chaque déploiement.

## Options envisagées

- Contours communaux de geo.api.gouv.fr, simplifiés et versionnés dans le dépôt, avec un test de point dans polygone au build.
- Appel à geo.api.gouv.fr pour chaque zone d'arrêt, à chaque build.
- Commune lue dans les `trip_headsign`, qui la portent en majuscules.

## Décision

Option retenue : « contours versionnés », parce que le build reste hors ligne et que le fichier ne change que si les communes changent.

`packages/pipeline/data/communes.geojson` contient les communes de la Métropole Rouen Normandie et celles, hors Métropole, où tombe un arrêt. Les contours sont simplifiés à environ 10 m. `pnpm data:communes` régénère le fichier. Le test de point dans polygone est écrit dans le projet, sans dépendance.

L'appel au build rendait chaque déploiement dépendant de la disponibilité de l'API, pour un millier de requêtes. Les `trip_headsign` ne donnent que la commune des terminus.

### Conséquences

- Positif : le build n'appelle aucun service pour situer les arrêts.
- Positif : un fichier d'environ 150 Ko, dont les diffs restent lisibles (une commune par ligne).
- Négatif : un arrêt créé dans une commune absente du fichier reçoit une commune `null` jusqu'à la régénération.
- Négatif : la simplification laisse des interstices de quelques mètres entre communes voisines. Un point qui y tombe revient à la commune la plus proche, à moins de 50 m.
- Négatif : un arrêt à quelques mètres d'une limite communale peut recevoir la commune voisine. Sur un échantillon de 114 zones comparées à geo.api.gouv.fr, un seul cas : « Clinique Saint-Antoine », rattachée à Bihorel au lieu de Bois-Guillaume. Une tolérance de 3 m ne corrige pas ce cas et fait passer le fichier à 250 Ko.
- Négatif : là où deux contours simplifiés se chevauchent, la première commune dans l'ordre des codes INSEE l'emporte.

## Limite connue : identifiant des zones d'arrêt

La commune s'attache aux zones d'arrêt fusionnées entre exploitants. Leur identifiant vient du `stop_id` de la zone de référence (TCAR, puis TAE, puis TNI). Il n'est pas garanti stable d'une publication du GTFS à l'autre. Il change si la zone de référence disparaît, si un groupe se recompose, ou si un exploitant ajoute une zone d'arrêt parente à des quais qui en étaient privés. Les favoris (#20) devront tolérer un identifiant inconnu.
