---
status: accepted
date: 2026-12-08
---

# Afficher la carte avec MapLibre GL JS et le fond de carte OpenFreeMap

## Contexte et problème

La page ligne doit montrer le tracé d'une ligne et ses zones d'arrêt sur une carte (#29), puis la position des véhicules (#30). Il faut une bibliothèque de carte et un fond de carte. Le projet n'a pas de budget pour un service payant et ne veut pas gérer de clé d'API. Le budget de performance (#27) limite le JS initial à 150 Ko gzip par page.

## Options envisagées

- MapLibre GL JS avec le fond de carte vectoriel d'OpenFreeMap.
- Leaflet avec les tuiles raster d'openstreetmap.org.
- Leaflet ou MapLibre avec un fournisseur à clé (MapTiler, Stadia Maps).
- Fond de carte auto-hébergé en PMTiles sur Vercel.
- Schéma SVG sans fond de carte.

## Décision

Option retenue : « MapLibre GL JS et OpenFreeMap », parce qu'OpenFreeMap est gratuit, sans clé ni quota, et propose un style clair (`positron`) et un style sombre (`dark`) accordés à la direction visuelle.

Leaflet pèse dix fois moins, mais la politique d'usage des tuiles d'openstreetmap.org déconseille leur usage par une application, et leurs tuiles raster ne suivent pas le thème sombre. Un fournisseur à clé ajoute un secret et un quota pour un projet personnel. L'auto-hébergement d'un extrait régional reste une issue de secours si OpenFreeMap disparaît : MapLibre lit aussi les PMTiles. Un schéma SVG ne situe pas la ligne dans la ville.

MapLibre GL JS est sous licence BSD-3-Clause. OpenFreeMap exige l'attribution OpenFreeMap, OpenMapTiles et OpenStreetMap, que le contrôle d'attribution de MapLibre affiche sur la carte.

### Conséquences

- Positif : aucune clé, aucun compte, aucun coût.
- Positif : le style suit le thème clair ou sombre de l'app.
- Négatif : MapLibre 6.21 pèse environ 300 Ko gzip, plus 150 Ko pour son worker et 10 Ko de CSS. La carte doit être chargée à la demande, hors du JS initial de toute page.
- Négatif : OpenFreeMap n'offre aucune garantie de service et peut s'arrêter sans préavis. Une panne du fond de carte n'affecte que la carte : le reste de l'app ne dépend pas d'OpenFreeMap.
- Négatif : la carte demande WebGL. Sans WebGL, elle affiche un message d'indisponibilité.
