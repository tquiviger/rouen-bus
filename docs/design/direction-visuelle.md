# Direction visuelle

Décision du 8 décembre 2026 (issue #16). Trois directions ont été maquettées sur les écrans accueil, arrêt et ligne : A « Signalétique », B « Nocturne », C « Seine ». La direction A est retenue, dans sa deuxième itération (A2), qui rend explicites les deux sens de chaque ligne.

Maquettes : canevas privé https://claude.ai/artifact/XccExho4N3mhiPBv5ZEbLD (ligne « A2. Les deux sens »).

## Principes

- Inspiration : la signalétique des transports. Typographie forte, filets fins, pas de cartes ni d'ombres.
- Les couleurs des lignes, issues du GTFS, sont les seules couleurs vives de l'interface.
- Le temps réel se signale par une icône et une couleur, jamais par la couleur seule.
- Les horaires utilisent des chiffres tabulaires pour rester alignés.

## Palette

| Rôle                          | Valeur                                      |
| ----------------------------- | ------------------------------------------- |
| Fond                          | `#F4F3EF`                                   |
| Texte principal, filets forts | `#111111`                                   |
| Texte secondaire              | `#5C5C56`                                   |
| Passage théorique             | `#6B6B65`                                   |
| Filets fins                   | `#D6D4CC`                                   |
| Temps réel                    | `#0B7A3B`                                   |
| Retard                        | `#B3261E`                                   |
| Lignes                        | `route_color` et `route_text_color` du GTFS |

## Typographie

Inter Tight (Google Fonts), graisses 400 à 800. Titres en 800 avec un interlettrage resserré, libellés de section en capitales grasses de 12 px.

## Écrans

- **Accueil** : recherche, favoris par sens (ligne et direction en grand) et favoris d'arrêt (toutes lignes), grille des lignes principales.
- **Arrêt** : vue « Par ligne » par défaut. Un bloc par ligne dans l'ordre du réseau, une ligne par sens, avec une étoile pour le suivre. Les branches d'un même sens sont regroupées. Un onglet « Par heure » liste tous les passages triés par heure.
- **Ligne** : encadré De / Vers avec un bouton pour inverser le sens. Onglet « Arrêts » avec le tracé, les correspondances et la position des véhicules. Onglet « Horaires » avec la grille du sens choisi.
- **Grille horaire** : colonne des arrêts fixe, défilement horizontal, prochain passage en noir à chaque arrêt.

## Points à traiter dans le design system (#17)

- Plusieurs couleurs de ligne n'atteignent pas un contraste de 4,5:1 avec leur couleur de texte (par exemple 33, F9 et T1). Il faut une règle de correction pour les pastilles.
- Le thème sombre reste à dériver de cette direction.
