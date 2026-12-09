# Direction visuelle

Décision du 8 décembre 2026 (issue #16). Trois directions ont été maquettées sur les écrans accueil, arrêt et ligne : A « Signalétique », B « Nocturne », C « Seine ». La direction A est retenue, dans sa deuxième itération (A2), qui rend explicites les deux sens de chaque ligne.

Maquettes : canevas privé https://claude.ai/artifact/XccExho4N3mhiPBv5ZEbLD (ligne « A2. Les deux sens »).

## Principes

- Inspiration : la signalétique des transports. Typographie forte, filets fins, pas de cartes ni d'ombres.
- Les couleurs des lignes, issues du GTFS, sont les seules couleurs vives de l'interface.
- Le temps réel se signale par une icône et une couleur, jamais par la couleur seule.
- Les horaires utilisent des chiffres tabulaires pour rester alignés.

## Palette

Les valeurs font foi dans `apps/web/src/design/tokens.css`. Le thème sombre est dérivé du clair : fond noir chaud, mêmes rôles, couleurs d'état éclaircies pour garder 4,5:1.

| Rôle                          | Clair     | Sombre    |
| ----------------------------- | --------- | --------- |
| Fond                          | `#F4F3EF` | `#121211` |
| Texte principal, filets forts | `#111111` | `#F4F3EF` |
| Texte secondaire              | `#5C5C56` | `#A9A8A0` |
| Passage théorique             | `#6B6B65` | `#9C9B94` |
| Filets fins                   | `#D6D4CC` | `#2F2E2B` |
| Temps réel                    | `#0B7A3B` | `#5BC788` |
| Retard                        | `#B3261E` | `#FF8F84` |

Le thème suit le réglage du système. `data-theme="light"` ou `"dark"` sur `<html>` le force.

## Pastilles de ligne

Les pastilles prennent `route_color` et `route_text_color` du GTFS, avec une correction quand le contraste est sous 4,5:1 (`apps/web/src/design/badgeColors.ts`) :

- La paire GTFS est gardée si elle atteint 4,5:1.
- Sinon, la couleur du texte est gardée. Le fond glisse vers le noir sous un texte clair, vers le blanc sous un texte foncé, jusqu'à 4,5:1. La teinte ne change pas.
- Un fond vide ou mal formé devient blanc, valeur par défaut du GTFS. Un texte vide ou mal formé devient noir ou blanc, celui qui contraste le plus avec le fond : le noir par défaut du GTFS obligerait à éclaircir un fond foncé.

Exemples : 33 passe de `#00A983` à un vert plus sombre, F9 et T1 de même. La ligne 26 (texte foncé sur `#0069B4`) obtient un bleu plus clair. Les pastilles sont identiques dans les deux thèmes. Un filet fin les détache du fond, pour les lignes blanches en clair et les lignes foncées en sombre.

La couleur corrigée ne sert qu'aux pastilles portant du texte. Un tracé de ligne peut garder la couleur GTFS.

## Typographie

Inter Tight, auto-hébergée via `@fontsource-variable/inter-tight` (sous-ensembles latins seulement), graisses 400 à 800. Titres en 800 avec un interlettrage resserré, libellés de section en capitales grasses de 12 px.

## Écrans

- **Accueil** : recherche, favoris par sens (ligne et direction en grand) et favoris d'arrêt (toutes lignes), grille des lignes principales.
- **Arrêt** : vue « Par ligne » par défaut. Un bloc par ligne dans l'ordre du réseau, une ligne par sens, avec une étoile pour le suivre. Les branches d'un même sens sont regroupées. Un onglet « Par heure » liste tous les passages triés par heure.
- **Ligne** : encadré De / Vers avec un bouton pour inverser le sens. Onglet « Arrêts » avec le schéma de ligne (le filet vertical qui relie les arrêts de la liste), les correspondances et la position des véhicules. Onglet « Horaires » avec la grille du sens choisi. Onglet « Carte » avec le tracé du sens (voir plus bas).
- **Grille horaire** : colonne des arrêts fixe, défilement horizontal, prochain passage en noir à chaque arrêt.

## Carte

Issue #29, ADR 0006. Troisième onglet de la page ligne, après « Arrêts » et « Horaires ». L'onglet Arrêts reste l'onglet par défaut et l'équivalent accessible de la carte.

- Fond de carte OpenFreeMap : `positron` en thème clair, `dark` en thème sombre. Il suit le thème de l'app (réglage système, forcé par `data-theme`) et change avec lui.
- Tracé : `route_color` brute du GTFS, sans la correction des pastilles, qui ne vaut que sous un texte. Il repose sur un liseré de la couleur du texte principal (`#111111` en clair, `#F4F3EF` en sombre), qui détache du fond les lignes blanches et jaune pâle. Trait de 3 à 6 px sur un liseré de 5 à 10 px, selon le zoom.
- Zones d'arrêt du sens : cercles blancs cerclés de la couleur de la ligne, sur un liseré de la couleur du texte principal. Rayon de 3,5 à 6 px, de 6 à 9 px pour les terminus principaux, dessinés au-dessus. Un appui dans un carré de 44 px autour d'une zone d'arrêt ouvre une bulle : nom, commune, lien « Voir l'arrêt ». La bulle suit le thème (fond et filet de l'app, sans ombre ni pointe), son bouton de fermeture fait 44 px. Un appui ailleurs la ferme. Les zones d'arrêt ne sont pas atteignables au clavier : l'onglet Arrêts en est l'équivalent.
- Cadrage sur tout le tracé du sens à l'ouverture, avec une marge qui dégage les contrôles. L'inversion du sens redessine le tracé et recadre.
- Cadre : hauteur restante de l'écran sous les onglets (20 rem au moins), filet fin, pas d'ombre. Nord toujours en haut : la rotation est désactivée.
- Contrôles MapLibre : zoom en bas à droite, au-dessus de l'attribution, pour ne pas couvrir les bulles sur mobile (#83). Boutons de 44 px, filet au lieu de l'ombre. Attribution compacte en bas à droite (OpenFreeMap, OpenMapTiles, OpenStreetMap).
- États : silhouette pleine pendant le chargement de MapLibre et du style. Erreur et « Réessayer » si le module ou le fond de carte ne répond pas. Sans WebGL 2 : « La carte ne peut pas s'afficher sur cet appareil » et un lien vers la liste des arrêts.

### Carte d'un sens sur la page arrêt

Spec #126. Vue « Par ligne » : le libellé d'un sens est un bouton de divulgation, suivi d'un chevron qui pivote à l'ouverture. La carte s'ouvre sous la rangée, une seule à la fois. Elle reprend les règles ci-dessus, sauf :

- Cadre de hauteur fixe, de 16 à 24 rem selon la hauteur de l'écran, résumé compris.
- Cadrage centré sur la zone d'arrêt de la page, au zoom 15. Pas de recadrage sur le tracé.
- Zone d'arrêt de la page : disque de la couleur de la ligne dans un anneau blanc, sur le liseré du texte principal, plus grand qu'un terminus. Sans bulle. Les autres zones d'arrêt restent creuses.
- Sans WebGL 2 : le message seul. Les attentes restent dans la rangée.

## Attente avant un passage

Sous une minute : « < 1 min ». Jusqu'à 59 minutes : « N min ». À partir de 60 minutes : l'heure de passage (Europe/Paris), précédée de « demain » ou de la date (« 10/12 ») si le passage tombe un autre jour. Un retard ou une avance d'au moins une minute s'affiche en « +N min » ou « −N min ». Attente et retard comptent les minutes entières, tronquées.

## Nom et icône

L'app s'appelle « Rouen Bus » (issue #28), un nom distinct de la marque Astuce. L'icône est un pictogramme de bus vu de face, clair (`#F4F3EF`) sur carré noir (`#111111`). Elle n'emprunte ni le logo ni les couleurs du réseau.

## Design system

Issue #17. Tokens dans `apps/web/src/design/`, composants dans `apps/web/src/components/`. Vitrine : `pnpm dev`, puis `/design.html` (`?theme=dark`, `?tab=hour`).
