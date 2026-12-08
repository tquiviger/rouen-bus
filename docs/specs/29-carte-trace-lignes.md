# Spec #29 : carte avec le tracé des lignes

## Problème

L'usager voit la liste des arrêts d'une ligne, mais pas où elle passe dans la ville. Il ne sait pas quelle zone d'arrêt est la plus proche de lui, ni par quels quartiers passe la ligne. Les noms d'arrêts seuls ne suffisent pas à quelqu'un qui connaît mal le réseau.

## Solution

La page ligne gagne un troisième onglet, « Carte », après « Arrêts » et « Horaires ». Il montre le tracé du sens affiché, aux couleurs de la ligne, et ses zones d'arrêt sur un fond de carte. Un appui sur une zone d'arrêt ouvre une bulle avec son nom, sa commune et un lien vers sa page. L'inversion du sens dans l'encadré De / Vers redessine le tracé.

La carte se charge à l'ouverture de l'onglet. Les autres onglets et les autres pages ne téléchargent rien de plus.

## User stories

1. En tant qu'usager, je veux voir le tracé d'une ligne sur une carte, pour savoir par où elle passe.
2. En tant qu'usager, je veux que le tracé prenne la couleur de la ligne, pour le reconnaître comme sur les plans du réseau.
3. En tant qu'usager, je veux voir un tracé blanc ou jaune pâle se détacher du fond de carte, pour suivre toutes les lignes, quelle que soit leur couleur.
4. En tant qu'usager, je veux que la carte montre le sens choisi dans l'encadré De / Vers, pour voir le chemin que je vais prendre.
5. En tant qu'usager, je veux que l'inversion du sens redessine la carte, pour comparer l'aller et le retour quand ils diffèrent.
6. En tant qu'usager, je veux voir toutes les branches et variantes du sens, pour savoir où se séparent les terminus.
7. En tant qu'usager, je veux voir les zones d'arrêt du sens sur la carte, pour repérer la plus proche de moi.
8. En tant qu'usager, je veux distinguer les terminus des autres zones d'arrêt, pour repérer les extrémités de la ligne.
9. En tant qu'usager, je veux toucher une zone d'arrêt pour voir son nom et sa commune, pour l'identifier sans ambiguïté.
10. En tant qu'usager, je veux un lien de la bulle vers la page de la zone d'arrêt, pour consulter ses prochains passages.
11. En tant qu'usager, je veux qu'un appui imprécis n'ouvre pas une autre page, pour ne pas perdre ma place sur la carte.
12. En tant qu'usager, je veux que la carte s'ouvre cadrée sur tout le tracé du sens, pour voir la ligne en entier sans manipuler la carte.
13. En tant qu'usager, je veux déplacer et zoomer la carte au doigt, à la souris et au clavier, pour regarder un quartier en détail.
14. En tant qu'usager, je veux une carte qui occupe l'écran disponible sans faire défiler la page, pour la manipuler sans conflit de gestes.
15. En tant qu'usager en thème sombre, je veux un fond de carte sombre, pour garder une interface cohérente la nuit.
16. En tant qu'usager sur mobile, je veux que la page ligne s'ouvre aussi vite qu'avant, pour ne pas payer la carte quand je ne l'ouvre pas.
17. En tant qu'usager, je veux un indicateur de chargement pendant que la carte se prépare, pour savoir qu'elle arrive.
18. En tant qu'usager, je veux un message clair et un bouton « Réessayer » si le fond de carte ne répond pas, pour ne pas rester devant un cadre vide.
19. En tant qu'usager d'un appareil sans WebGL, je veux un message qui dit que la carte ne peut pas s'afficher, et un renvoi vers l'onglet Arrêts.
20. En tant qu'usager d'un lecteur d'écran, je veux que l'onglet Arrêts reste l'équivalent complet de la carte, pour accéder aux mêmes informations.
21. En tant qu'usager d'un lecteur d'écran, je veux que la carte porte un libellé qui nomme la ligne et le sens, pour savoir ce qu'elle montre.
22. En tant qu'usager, je veux voir la mention des sources du fond de carte, pour savoir d'où viennent les données.
23. En tant que mainteneur, je veux que le tracé vienne du GTFS à chaque build, pour qu'il suive les changements du réseau sans intervention.
24. En tant que mainteneur, je veux qu'un trajet sans chemin publié reçoive un tracé d'arrêt à arrêt, pour qu'aucune ligne n'ait une carte vide.
25. En tant que mainteneur, je veux un fichier de ligne qui reste sous son budget de taille, pour garder la page ligne rapide.
26. En tant que mainteneur, je veux que le budget de performance échoue si la carte entre dans le JS initial d'une page, pour ne pas dégrader l'app sans le voir.
27. En tant que mainteneur, je veux un composant de carte qui accepte d'autres calques, pour ajouter les véhicules (#30) sans le réécrire.

## Décisions d'implémentation

### Données

- Le pipeline lit `shapes.txt`. Le lecteur de tables typées gagne une table `shapes` (identifiant, latitude, longitude, rang).
- Chaque sens du fichier de ligne gagne son tracé : la liste des polylignes distinctes de ses variantes. Une polyligne est une suite de couples `[longitude, latitude]`.
- Le tracé d'une variante est la shape de ses trajets. Un trajet sans `shape_id`, ou dont la shape est absente, reçoit la suite des positions de ses zones d'arrêt. Le pipeline compte ces cas et avertit, sans échouer.
- Les polylignes sont simplifiées par Douglas-Peucker avec une tolérance de 2 m, puis arrondies à 5 décimales (environ 1 m). Les doublons après simplification disparaissent.
- Chaque zone d'arrêt du fichier de ligne gagne sa position (latitude, longitude de la zone d'arrêt fusionnée).
- Le tracé reste dans le fichier de ligne, sans fichier à part : il ajoute au plus 3,8 Ko gzip (ligne 311) et 300 octets en médiane. Le budget du fichier de ligne (25 Ko gzip) ne change pas.
- La simplification s'écrit dans le projet, sans dépendance, comme le test de point dans polygone des communes (ADR 0005).

### Interface

- La page ligne a trois onglets : « Arrêts » (par défaut), « Horaires », « Carte ». L'onglet choisi ne va pas dans l'URL, comme aujourd'hui.
- L'onglet Carte importe dynamiquement le module de carte, qui importe MapLibre GL JS et sa feuille de style. Rien de ce module n'entre dans le graphe statique d'une page.
- Le module de carte expose un composant qui reçoit le détail de la ligne et l'indice du sens. Une fonction pure en tire les données à dessiner : collection GeoJSON des polylignes, collection GeoJSON des zones d'arrêt (identifiant, nom, commune, terminus ou non) et emprise.
- Fond de carte : style OpenFreeMap `positron` en thème clair, `dark` en thème sombre. Le thème suit la même règle que l'app (réglage système, forcé par `data-theme`). Voir l'ADR 0006.
- Tracé : `route_color` brute, sans la correction des pastilles, sur un liseré qui contraste avec le fond (foncé en clair, clair en sombre). Zones d'arrêt : cercles blancs cerclés de la couleur de la ligne, terminus plus grands.
- La carte s'ouvre cadrée sur l'emprise du sens, avec une marge. Le changement de sens recadre.
- Un appui sur une zone d'arrêt ouvre une bulle MapLibre : nom, commune, lien « Voir l'arrêt » vers sa page. La zone de toucher fait au moins 44 px.
- La carte occupe la hauteur restante de l'écran sous les onglets. Pas de gestes coopératifs.
- Attribution : contrôle MapLibre compact, en bas à droite. Le README cite OpenFreeMap, OpenMapTiles et OpenStreetMap dans ses sources. Le pied de page ne change pas.
- États : squelette pendant le chargement du module et du style. Erreur réseau sur le module ou le style : message et « Réessayer », avec les composants d'état de #25. WebGL absent : « La carte ne peut pas s'afficher sur cet appareil », avec un lien vers l'onglet Arrêts.
- Accessibilité : la carte est une région libellée « Carte de la ligne <nom court>, vers <libellé du sens> ». Les contrôles de zoom et le déplacement au clavier de MapLibre restent actifs.
- Extension pour #30 : le composant accepte des calques supplémentaires sous forme de sources et de calques MapLibre, ajoutés au-dessus du tracé.

## Décisions de test

- Un bon test vérifie un comportement observable : le contenu du fichier de ligne, les données à dessiner, ce que l'onglet affiche. Pas l'appel interne à MapLibre.
- Pipeline : tests de la construction du tracé sur un GTFS minimal en mémoire, comme les tests existants de la construction des fichiers de ligne. Cas : shape réelle simplifiée, trajets de variantes différentes, doublons fusionnés, trajet sans shape, shape inconnue, position des zones d'arrêt.
- Simplification : tests unitaires de Douglas-Peucker (tolérance respectée, extrémités gardées, polyligne de deux points).
- Web : tests de la fonction pure qui produit les données à dessiner, sur les fixtures existantes de la page ligne (Métro, F8) complétées d'un tracé.
- Web : tests de la page ligne avec un module de carte factice. L'onglet Carte existe. Le module n'est demandé qu'à son ouverture. L'échec du chargement affiche l'erreur et « Réessayer ».
- MapLibre ne tourne pas sous jsdom (pas de WebGL) : le composant qui l'enveloppe reste mince et n'a pas de test unitaire. Il se vérifie à la main sur `pnpm dev`.
- Budget de performance (#27) : `pnpm perf:js` garantit que MapLibre reste hors du JS initial. Lighthouse mesure la page du Métro sur l'onglet Arrêts, inchangé.

## Hors périmètre

- Position des véhicules (#30).
- Carte du réseau entier, carte sur la page arrêt.
- Géolocalisation de l'usager et recherche de l'arrêt le plus proche.
- Tracé réel des lignes TCAR et TNI depuis OpenStreetMap ou par recalage sur la voirie.
- Fond de carte auto-hébergé.
- Lien profond vers l'onglet Carte.

## Notes

- Constat du 8 décembre 2026 sur le GTFS publié : les 23 358 trajets ont une shape, 372 shapes distinctes pour 112 lignes. Seules les 52 shapes de TAE suivent la voirie (26 points par arrêt en moyenne). Les 320 shapes TCAR et TNI, préfixées `AUTO`, ont exactement un point par arrêt, à la position du quai. Le tracé de ces lignes, Métro, TEOR et Fast compris, relie donc les arrêts en ligne droite. Le pipeline lit `shapes.txt` sans cas particulier : si l'exploitant publie un jour le chemin réel, il apparaîtra sans changement de code.
- Question ouverte : faut-il remplacer les lignes droites de TCAR et TNI par les relations de lignes d'OpenStreetMap, versionnées comme les contours communaux ? Recommandation : non pour #29. À rouvrir si les lignes droites gênent la lecture du Métro ou de TEOR. Cela demanderait une ADR (source tierce, licence ODbL).
- La direction visuelle (#16) parle du « tracé » dans l'onglet Arrêts : c'est le schéma vertical de la liste des arrêts. Le glossaire réserve désormais « tracé » au chemin géographique. Le premier ticket d'interface met à jour la direction visuelle pour décrire l'onglet Carte et appeler « schéma de ligne » le filet de la liste.
- Taille mesurée : MapLibre GL JS 6.21 pèse 303 Ko gzip, son worker 151 Ko, sa CSS 10 Ko. Les styles OpenFreeMap font 21 à 25 Ko.

## Décisions du grill

Décisions prises sans l'avis de l'auteur, la session étant autonome. Chacune est la réponse recommandée.

1. La carte vit dans un troisième onglet « Carte » de la page ligne, pas dans l'onglet Arrêts : l'onglet par défaut reste léger et la page du Métro garde son score Lighthouse.
2. Pas de carte sur la page arrêt ni de carte du réseau pour #29.
3. La carte montre le sens affiché par l'encadré De / Vers, pas les deux sens superposés.
4. Toutes les variantes du sens sont dessinées, dédoublonnées.
5. Le tracé vient de `shapes.txt`, avec ses lignes droites pour TCAR et TNI. Pas d'OpenStreetMap ni de recalage sur la voirie.
6. Un trajet sans shape reçoit un tracé d'arrêt à arrêt, avec un avertissement au build.
7. Le tracé et la position des zones d'arrêt vont dans le fichier de ligne existant, pas dans un fichier à part.
8. Simplification à 2 m et arrondi à 5 décimales : 3,8 Ko gzip au plus par ligne, contre 2,4 Ko à 5 m. L'écart reste faible et le tracé colle mieux à la voirie au zoom maximal.
9. Un marqueur par zone d'arrêt, pas par quai.
10. Un appui ouvre une bulle avec un lien, pas une navigation directe.
11. MapLibre GL JS et OpenFreeMap, styles `positron` et `dark` (ADR 0006).
12. Couleur GTFS brute sur un liseré contrasté, pour les 7 lignes blanches et les 56 lignes jaunes `#FDC300`.
13. Cadrage initial sur l'emprise du sens, recadrage au changement de sens.
14. Carte sur la hauteur restante de l'écran, sans gestes coopératifs.
15. Attribution sur la carte et dans le README, pas dans le pied de page.
16. Erreur et « Réessayer » sur panne du module ou du style. Message dédié sans WebGL.
17. L'onglet Arrêts tient lieu d'équivalent accessible. La carte porte un libellé.
18. L'onglet ne va pas dans l'URL.
19. Le composant de carte accepte des calques supplémentaires pour #30.
20. Glossaire : « Tracé » et « Fond de carte » ajoutés.
