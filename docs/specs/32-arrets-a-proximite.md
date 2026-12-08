# Arrêts à proximité par géolocalisation

Issue : #32. Milestone : Plus tard. Epic : évolutions.

## Problème

L'usager qui attend un bus près de chez lui, ou qui découvre un quartier, doit connaître le nom de l'arrêt pour le chercher. Il ne le connaît pas toujours. Taper un nom sur mobile prend du temps, avec des fautes.

## Solution

Un écran « Arrêts à proximité », ouvert depuis l'accueil. Sur action de l'usager, l'app demande sa position au navigateur. Elle affiche les cinq zones d'arrêt les plus proches à 1 km au plus, triées par distance à vol d'oiseau. Chaque zone d'arrêt montre ses quatre prochains passages, toutes lignes confondues, avec le temps réel. Tout le calcul a lieu sur l'appareil : la position n'est jamais envoyée à un serveur.

## User stories

1. En tant qu'usager, je veux voir les arrêts les plus proches de moi sans rien taper, pour trouver mon bus plus vite.
2. En tant qu'usager, je veux accéder à cette liste depuis l'accueil, pour l'atteindre en un geste.
3. En tant qu'usager, je veux que l'app ne me demande ma position que lorsque j'appuie sur un bouton, pour ne pas être surpris par une demande d'autorisation.
4. En tant qu'usager, je veux savoir avant la demande à quoi servira ma position et qu'elle reste sur mon téléphone, pour accepter en confiance.
5. En tant qu'usager qui a déjà autorisé la géolocalisation, je veux que la liste se charge dès l'ouverture de l'écran, pour ne pas appuyer deux fois.
6. En tant qu'usager, je veux voir la distance de chaque arrêt, pour choisir celui où aller.
7. En tant qu'usager, je veux savoir que la distance est à vol d'oiseau, pour ne pas la prendre pour un trajet à pied.
8. En tant qu'usager, je veux les arrêts triés du plus proche au plus éloigné, pour lire le plus utile en premier.
9. En tant qu'usager, je veux voir la commune d'un arrêt, pour distinguer deux arrêts homonymes.
10. En tant qu'usager, je veux voir les prochains passages de chaque arrêt avec leur ligne et leur terminus, pour décider sans ouvrir chaque page arrêt.
11. En tant qu'usager, je veux que ces passages tiennent compte du temps réel quand il est disponible, comme sur la page arrêt.
12. En tant qu'usager, je veux que les passages se mettent à jour pendant que je regarde l'écran, pour suivre l'arrivée du bus.
13. En tant qu'usager, je veux ouvrir la page d'un arrêt de la liste, pour voir tous ses passages et le mettre en favori.
14. En tant qu'usager qui revient de la page d'un arrêt, je veux retrouver la même liste sans nouvelle localisation, pour comparer les arrêts.
15. En tant qu'usager qui s'est déplacé, je veux actualiser ma position, pour obtenir les arrêts de mon nouvel emplacement.
16. En tant qu'usager qui a refusé la géolocalisation, je veux un message qui explique comment la réactiver et un lien vers la recherche, pour ne pas rester bloqué.
17. En tant qu'usager dont le téléphone ne trouve pas sa position, je veux un message clair et un bouton « Réessayer ».
18. En tant qu'usager sans aucun arrêt à moins de 1 km, je veux voir l'arrêt le plus proche malgré tout, avec sa distance.
19. En tant qu'usager hors du réseau, je veux un message qui le dit, plutôt qu'une liste d'arrêts à des dizaines de kilomètres.
20. En tant qu'usager dont la position est imprécise, je veux en être averti, pour vérifier la liste.
21. En tant qu'usager d'un navigateur sans géolocalisation, je ne veux pas voir de bouton qui ne mène à rien.
22. En tant qu'usager attentif à sa vie privée, je veux que ma position ne soit ni enregistrée ni transmise.
23. En tant qu'usager de lecteur d'écran, je veux entendre l'état de la localisation et le nombre d'arrêts trouvés, sans chercher dans la page.
24. En tant qu'usager de lecteur d'écran, je veux que chaque arrêt annonce son nom, sa commune et sa distance en texte.
25. En tant qu'usager au clavier, je veux atteindre le bouton et chaque arrêt au clavier, dans l'ordre de lecture.
26. En tant qu'usager sur réseau mobile lent, je veux que cette fonctionnalité n'alourdisse pas le chargement de l'accueil.
27. En tant qu'usager qui cache l'onglet, je ne veux pas que l'app continue d'interroger le temps réel.
28. En tant que mainteneur, je veux que l'index de recherche reste sous son budget de 100 Ko compressé.

## Décisions d'implémentation

### Données

- L'index de recherche gagne la position de chaque zone d'arrêt : champs `lat` et `lon` de `SearchStopArea`, arrondis à 5 décimales (environ 1 m). C'est la position de la zone de référence, déjà calculée par le pipeline pour les zones d'arrêt.
- Impact mesuré sur le GTFS du 8 décembre 2026 (1 116 zones d'arrêt) : 20,7 Ko → 29,6 Ko en gzip, 17,1 Ko → 22,7 Ko en brotli. Le budget de 100 Ko compressé, déjà contrôlé par le pipeline, reste large.
- Pas de fichier de positions séparé : un seul téléchargement, et pas de risque de mélanger deux versions du GTFS entre l'index et les positions.

### Calcul

- Une fonction pure prend l'index et la position de l'usager, et rend les arrêts à proximité avec leur distance : les cinq zones d'arrêt les plus proches à 1 km au plus, triées par distance, puis par nom à égalité.
- Si aucune zone n'est à 1 km au plus, elle rend la plus proche à 5 km au plus, marquée comme telle. Au-delà de 5 km, elle rend une liste vide : l'usager est hors du réseau.
- Distance à vol d'oiseau, approximation équirectangulaire, comme le regroupement des zones d'arrêt du pipeline. Une distance à pied demanderait un moteur d'itinéraire (voir #35), hors de l'architecture de l'ADR 0001.
- Mesures sur le réseau : depuis une zone d'arrêt, on trouve en médiane 12 zones à 1 km au plus ; 16 % des zones en ont moins de 5. Le rayon de 1 km donne cinq arrêts en ville et quelques-uns en périphérie.
- Affichage de la distance : arrondie à 10 m sous 1 km (« 240 m »), au dixième de km au-delà (« 1,3 km »). La mention « à vol d'oiseau » figure une fois, sous le titre de la liste.

### Écran et point d'entrée

- Nouvel écran `/a-proximite`, titre « Arrêts à proximité », chargé à la demande comme les pages arrêt et ligne.
- Point d'entrée : un lien « Arrêts à proximité » sur l'accueil, sous le texte d'introduction, au-dessus des favoris. Pas de lien dans l'en-tête ni sur l'écran de recherche dans cette spec.
- Le lien n'est rendu que si le navigateur offre la géolocalisation dans un contexte sécurisé (HTTPS, ou localhost en développement). Ce test ne charge aucun code de l'écran.

### Autorisation et localisation

- L'écran interroge l'état de l'autorisation (API Permissions) sans déclencher de demande. Si elle est déjà accordée, il localise l'usager tout de suite. Sinon, ou si l'API manque, il affiche une explication courte et un bouton « Utiliser ma position ». La demande du navigateur ne part que de ce bouton.
- Texte de l'explication : la position sert à trouver les arrêts proches, elle reste sur l'appareil.
- Une seule lecture de position par action (`getCurrentPosition`), sans suivi continu. Haute précision demandée, délai de 10 s, position en cache acceptée jusqu'à 60 s.
- La position est gardée en mémoire pour la session : un retour arrière depuis une page arrêt retrouve la même liste. Elle n'est jamais écrite dans le stockage local, l'URL ou un journal.
- Un bouton « Actualiser ma position » relance la lecture.
- Précision au-delà de 200 m : une mention « Position approximative, à 300 m près » accompagne la liste.

### États

| État | Affichage |
| --- | --- |
| Avant toute demande | Explication et bouton « Utiliser ma position » |
| Localisation en cours | « Recherche de votre position… » |
| Refus | Comment réactiver la géolocalisation dans le navigateur, lien vers la recherche. Pas de nouvelle demande automatique : le navigateur la bloquerait. |
| Position indisponible ou délai dépassé | Message et bouton « Réessayer » |
| Aucun arrêt à 1 km, un arrêt à 5 km au plus | « Aucun arrêt à moins de 1 km. Le plus proche : » puis cet arrêt |
| Aucun arrêt à 5 km | « Vous semblez hors du réseau Astuce. » et lien vers la recherche |
| Index en erreur | Même message que les favoris quand les données ne se chargent pas |

### Prochains passages

- Chaque arrêt à proximité est une carte identique à celle d'un favori d'arrêt : nom, commune, distance, quatre prochains passages toutes lignes confondues, temps réel. Le nom mène à la page arrêt.
- Le suivi des départs et du temps réel réutilise celui des favoris de l'accueil, généralisé à une liste quelconque de zones d'arrêt : un fichier de départs par zone, un sondage temps réel par zone toutes les 30 s, rien pendant que l'onglet est caché.
- Charge : au plus cinq requêtes temps réel toutes les 30 s, comme cinq favoris d'arrêt. Le cache de 20 s du CDN absorbe les écrans ouverts sur les mêmes arrêts. Au chargement : cinq fichiers de départs (2 Ko gzip en médiane) et le fichier des dates de service.
- Une nouvelle position remplace la liste : les zones sorties de la liste arrêtent leur sondage.

### Vie privée

- Aucun appel réseau ne porte la position. Le calcul se fait sur l'index déjà téléchargé.
- Les requêtes de départs et de temps réel ne portent que des identifiants de zone d'arrêt, comme l'ouverture d'une page arrêt. Elles révèlent au serveur le quartier consulté, pas la position. C'est accepté : un usager qui consulte ses arrêts habituels révèle déjà autant.

### Accessibilité

- Une zone `aria-live` polie annonce l'état : recherche en cours, nombre d'arrêts trouvés, erreur. Après la localisation, le focus va au titre de la liste.
- La distance est du texte dans le lien de chaque carte, lu avec le nom et la commune.
- Pas de carte géographique : la liste suffit, et la recherche reste l'alternative pour qui refuse la géolocalisation.
- Les boutons ont un libellé explicite. Les états ne reposent pas sur la couleur seule.

### Performance (#27)

- L'écran est un module chargé à la demande. L'accueil n'ajoute que le lien et le test de disponibilité de la géolocalisation, quelques centaines d'octets.
- Le JavaScript initial reste sous 150 Ko compressé. L'accueil sans favori, mesuré par Lighthouse, ne télécharge ni l'index ni l'écran.

## Décisions de test

- Un bon test vérifie le comportement visible depuis l'interface publique d'un module, pas son implémentation.
- Pipeline : la construction de l'index inclut la position arrondie de chaque zone d'arrêt. Antériorité : les tests de construction de l'index et des zones d'arrêt.
- Calcul des arrêts à proximité : fonction pure testée sur un index de quelques zones aux positions connues. Cas : tri par distance, limite de cinq, rayon de 1 km, repli sur l'arrêt le plus proche à 5 km, hors réseau, égalité de distance. Antériorité : les tests de la recherche sur l'index de test.
- Formatage de la distance : arrondis sous et au-delà de 1 km. Antériorité : le formatage des attentes.
- Localisation : un module qui enveloppe la géolocalisation et l'API Permissions, avec un navigateur factice injecté. Cas : autorisation déjà accordée, demande sur action, refus, indisponibilité, délai, précision faible, API absente.
- Suivi des zones d'arrêt : les tests existants du suivi des favoris couvrent la version généralisée, avec un cas de remplacement complet de la liste.
- Écran : rendu de chaque état du tableau avec un navigateur factice, comme les tests des pages existantes. Le point d'entrée de l'accueil n'apparaît pas sans géolocalisation.

## Hors périmètre

- Distance ou temps à pied, itinéraire jusqu'à l'arrêt (#35).
- Carte avec les arrêts autour de l'usager (#29).
- Suivi continu de la position pendant un déplacement.
- Recherche d'arrêts autour d'une adresse saisie.
- Accès depuis l'en-tête ou l'écran de recherche.
- Fonctionnement hors ligne (#33).

## Notes

- Le code de l'app vit encore sur des branches empilées non fusionnées, dont la plus complète est celle des favoris (#20). L'implémentation part de cette branche, ou de main une fois la pile fusionnée.
- Pas d'ADR : ajouter deux champs à l'index et calculer la distance dans le navigateur se défait facilement.

## Décisions du grill

1. **Point d'entrée** : un écran dédié `/a-proximite`, ouvert par un lien sur l'accueil. Une section intégrée à l'accueil aurait alourdi la page mesurée par Lighthouse et perdu le retour arrière.
2. **Demande d'autorisation** : uniquement sur le bouton « Utiliser ma position », précédé d'une explication. Localisation automatique seulement si l'autorisation est déjà accordée.
3. **Navigateur sans géolocalisation ou contexte non sécurisé** : le lien de l'accueil n'est pas rendu.
4. **Distance** : à vol d'oiseau, dite comme telle. La distance à pied attend un moteur d'itinéraire.
5. **Nombre et rayon** : cinq arrêts au plus, à 1 km au plus. Repli sur l'arrêt le plus proche jusqu'à 5 km, puis message « hors du réseau ».
6. **Position des zones d'arrêt** : dans l'index de recherche, à 5 décimales. +8,9 Ko gzip, total 29,6 Ko pour un budget de 100 Ko.
7. **Prochains passages** : quatre par arrêt, toutes lignes, avec le temps réel, dans la carte des favoris d'arrêt réutilisée. Au plus cinq requêtes temps réel toutes les 30 s, en pause quand l'onglet est caché.
8. **Position** : une lecture par action, gardée en mémoire pour la session, jamais stockée ni transmise. Bouton « Actualiser ma position ».
9. **Vie privée** : aucun appel ne porte la position. Les identifiants de zone d'arrêt envoyés au temps réel sont acceptés.
10. **Accessibilité** : annonces `aria-live`, focus sur le titre de la liste, distance en texte, pas de carte.
11. **Performance** : écran chargé à la demande, rien de plus sur l'accueil qu'un lien.
12. **ADR** : aucun, la décision se défait facilement.
