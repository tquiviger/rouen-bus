# Spec #126 : suivre sur une carte les véhicules qui arrivent à un arrêt

## Problème

Sur la page d'une zone d'arrêt, l'usager voit dans combien de minutes passent ses prochains bus. Il ne voit pas où ils sont. Il ne peut pas juger s'il a le temps de marcher jusqu'à l'arrêt, ni vérifier qu'un bus annoncé est en route. La position des véhicules (#30) n'existe que sur la carte de la page ligne, qui montre toute la ligne et pas son arrêt.

## Solution

Sur la page arrêt, vue « Par ligne », le libellé d'un sens (« → Mont aux Malades ») devient un bouton qui ouvre une carte juste sous ce sens. Un second appui la referme. L'étoile des favoris reste à part.

La carte montre le tracé du sens, la zone d'arrêt et les véhicules suivis : ceux qui réalisent les passages listés pour ce sens. Chaque véhicule porte son attente (« 3 min »), la même que dans la liste. Le cadrage englobe la zone d'arrêt et le véhicule du prochain passage.

Sous la carte, un texte donne pour chaque passage la zone d'arrêt courante de son véhicule : « 3 min, à Boulingrin » quand il y est arrêté, « 3 min, vers Boulingrin » sinon. Un passage sans véhicule localisé le dit.

Toutes les lignes proposent la carte. Pour un exploitant qui ne publie pas de positions (TAE), elle montre le tracé et l'arrêt avec « Cet exploitant ne publie pas la position de ses véhicules. »

## Récits utilisateur

1. En tant qu'usager à un arrêt, je veux ouvrir une carte depuis un sens d'une ligne, pour voir où sont les véhicules qui vont passer.
2. En tant qu'usager, je veux que la carte s'ouvre sous le sens choisi, sans quitter la page, pour garder la liste des passages sous les yeux.
3. En tant qu'usager, je veux refermer la carte en touchant de nouveau le sens, pour retrouver la liste compacte.
4. En tant qu'usager, je veux que l'étoile des favoris reste un bouton distinct, pour ne pas ajouter un favori en voulant ouvrir la carte.
5. En tant qu'usager, je veux ne voir que les véhicules des passages listés, pour ne pas confondre mon bus avec un autre de la ligne.
6. En tant qu'usager, je veux lire l'attente de chaque véhicule sur la carte, pour savoir lequel est le prochain sans recouper avec la liste.
7. En tant qu'usager, je veux que l'attente affichée sur la carte soit celle de la liste, pour ne jamais lire deux valeurs différentes.
8. En tant qu'usager, je veux que la carte cadre l'arrêt et le prochain véhicule, pour voir la distance qui les sépare sans manipuler la carte.
9. En tant qu'usager, je veux que l'arrêt où j'attends se distingue des autres zones d'arrêt du tracé, pour me repérer tout de suite.
10. En tant qu'usager, je veux que les véhicules et leurs attentes se mettent à jour seuls, pour suivre l'approche du bus.
11. En tant qu'usager, je veux que la carte ne recadre pas pendant que je la déplace, pour garder la vue que j'ai choisie.
12. En tant qu'usager d'un lecteur d'écran, je veux un texte sous la carte qui dit où se trouve chaque véhicule suivi, pour avoir la même information que sur la carte.
13. En tant qu'usager d'un lecteur d'écran, je ne veux pas que ce texte soit relu à chaque rafraîchissement, pour pouvoir continuer à naviguer.
14. En tant qu'usager d'un lecteur d'écran, je veux être averti quand les positions deviennent anciennes ou indisponibles, pour savoir que la carte ne fait plus foi.
15. En tant qu'usager au clavier, je veux que le bouton du sens annonce s'il est ouvert ou fermé, et que le focus y reste, pour ne pas perdre ma place.
16. En tant qu'usager, je veux savoir qu'un passage théorique n'a pas de véhicule localisé, pour ne pas chercher un bus absent de la carte.
17. En tant qu'usager, je veux savoir qu'un passage temps réel n'a pas de véhicule localisé, pour comprendre pourquoi il manque sur la carte.
18. En tant qu'usager, je veux qu'un passage supprimé n'ait pas de véhicule sur la carte et soit dit supprimé dans le texte.
19. En tant qu'usager d'une ligne TAE, je veux ouvrir quand même la carte et lire que l'exploitant ne publie pas les positions, pour ne pas croire à une panne.
20. En tant qu'usager, je veux un message clair quand les positions sont indisponibles, en gardant le tracé et l'arrêt sur la carte.
21. En tant qu'usager, je veux que les positions anciennes soient estompées et signalées, pour ne pas prendre un véhicule figé pour un véhicule à l'arrêt.
22. En tant qu'usager après la fin de service, je veux ouvrir la carte d'un sens et lire que ses prochains passages sont théoriques, sans véhicule.
23. En tant qu'usager sur un appareil sans WebGL, je veux un message qui dit que la carte ne peut pas s'afficher, la liste restant lisible.
24. En tant qu'usager sur mobile, je veux qu'une seule carte soit ouverte à la fois, pour économiser batterie et données.
25. En tant qu'usager sur mobile, je veux une carte assez haute pour être lisible sans repousser toute la page hors de l'écran.
26. En tant qu'usager, je veux toucher un véhicule pour connaître son sens et l'âge de sa position, comme sur la page ligne.
27. En tant qu'usager pressé, je veux que la page arrêt s'ouvre aussi vite qu'avant, pour que la carte ne ralentisse pas l'accès aux horaires.
28. En tant qu'usager de la page ligne, je veux que sa carte reste identique, pour ne pas subir les effets de cette évolution.
29. En tant que mainteneur, je veux une seule carte paramétrée par une mise au point, pour ne pas maintenir deux composants de carte.

## Décisions d'implémentation

### Flux et API des véhicules

- Le décodeur VehiclePositions lit aussi `stop_id` (champ 7), `current_stop_sequence` (champ 3) et `current_status` (champ 4). Un `current_status` absent vaut `IN_TRANSIT_TO`, la valeur par défaut du protobuf.
- La fonction des véhicules traduit le quai (`stop_id`) en zone d'arrêt en inversant la correspondance des quais par zone d'arrêt, déjà produite pour le temps réel des zones d'arrêt. Ce fichier rejoint celui des lignes dans les fichiers embarqués par la fonction des véhicules (une seule clé de glob, à vérifier par un build Vercel local).
- `LineVehicle` gagne un champ, ajout compatible : la carte de la page ligne l'ignore, et un client plus ancien resté en cache aussi.

  ```ts
  /** Zone d'arrêt courante. null : le flux ne publie pas de quai, ou ce quai est inconnu. */
  current_stop: {
    stop_area_id: string; // StopArea.id
    status: "STOPPED_AT" | "INCOMING_AT" | "IN_TRANSIT_TO";
  } | null;
  ```

- `current_stop_sequence` est décodé mais pas exposé : aucun écran ne s'en sert.
- Une correspondance des quais absente ou illisible ne prive pas la page ligne de ses véhicules : la fonction répond avec `current_stop` à null pour tous, et le journalise. Seule l'absence de la correspondance des lignes donne une 503, comme aujourd'hui.

### Page arrêt

- Dans la vue « Par ligne », le libellé de chaque sens devient un bouton de divulgation : `aria-expanded`, `aria-controls` vers la région de la carte, petit chevron qui pivote (sans animation sous `prefers-reduced-motion`). Son nom accessible reste « Vers Mont aux Malades ». L'étoile des favoris reste un bouton distinct dans la même rangée.
- Une seule carte ouverte sur la page : ouvrir un sens referme l'autre. Un seul contexte WebGL et un seul sondage des véhicules à la fois.
- L'état ouvert est désigné par la ligne et le sens. Il survit aux rafraîchissements des passages. Si le sens disparaît de la liste, sa carte disparaît avec lui.
- Le focus reste sur le bouton à l'ouverture comme à la fermeture. La carte suit le bouton dans l'ordre du document.
- `StopBoardView` reste présentationnel : il reçoit de la page de quoi rendre la carte d'un sens ouvert, comme il reçoit déjà l'étoile de chaque sens.
- La carte d'un sens charge à l'ouverture le fichier de la ligne par le chargeur de la page ligne. Elle prend le sens dont le `direction_id` est celui de la rangée. Sans sens correspondant, la carte s'ouvre sans tracé, sur la zone d'arrêt.
- Le module de carte est celui de la page ligne, chargé à la demande par le même chargeur : il partage son chunk et reste hors du JS initial de la page arrêt (#27). Le panneau de carte, léger, entre dans le graphe statique de la page arrêt.
- Hauteur fixe sous la rangée, entre 16 rem et 24 rem selon la hauteur de l'écran, résumé compris. Le panneau de la page ligne garde sa hauteur mesurée.

### Mise au point de la carte

- `LineMap` reçoit une mise au point facultative. Sans elle, la carte de la page ligne ne change pas.

  ```ts
  type MapFocus = {
    /** Zone d'arrêt de la page : position et nom. */
    stopArea: { id: string; name: string; lon: number; lat: number };
    /** Passages listés pour le sens, dans l'ordre de la liste. */
    departures: readonly {
      tripId: string;
      /** Attente telle que la liste l'affiche (« 3 min », « 14:32 »). */
      wait: string;
      kind: "realtime" | "theoretical" | "cancelled";
    }[];
    /** Noms des zones d'arrêt, par StopArea.id, tirés de l'index de recherche. */
    stopAreaNames: ReadonlyMap<string, string>;
  };
  ```

- La page calcule les attentes avec la même fonction que la liste, au même instant : la carte ne recalcule rien. La carte n'importe aucune valeur de la page arrêt, seulement des types, sinon son chunk tirerait celui de la page (`pnpm perf:js`).
- Véhicules dessinés : ceux dont le `trip_id` est celui d'un passage non supprimé de la mise au point, quel que soit le temps réel du passage. Les autres véhicules du sens sont masqués. Un trajet listé deux fois (boucle) prend la première attente.
- Chaque véhicule dessiné porte une étiquette permanente avec son attente : texte d'un calque `symbol`, police du fond de carte OpenFreeMap (« Noto Sans Bold », vérifiée dans le style), halo pour le contraste, jamais masquée par une collision.
- La zone d'arrêt de la page a son propre calque, plus visible que les autres zones du tracé, sans bulle. Les autres zones et la bulle des véhicules restent celles de la page ligne.
- Cadrage : la carte s'ouvre centrée sur la zone d'arrêt. À la première réponse qui contient un véhicule suivi, elle cadre la zone d'arrêt et le véhicule du premier passage qui en a un, une seule fois. Elle ne recadre plus ensuite, pour ne pas contrarier l'usager qui la déplace.

### Texte sous la carte

- Un `VehicleSummary` élargi remonte de `LineMap` au panneau par `onVehicleSummary`, comme sur la page ligne :
  - `status` : seul texte dans la zone live permanente. Avec une mise au point, il ne porte que l'état : vide quand les positions sont à jour, sinon « Positions anciennes. », « Positions des véhicules indisponibles. » ou « Cet exploitant ne publie pas la position de ses véhicules. »
  - `age` : « Dernier relevé il y a 40 s. », hors zone live.
  - `followed` : une phrase par passage, dans l'ordre de la liste, hors zone live (#26). Vide quand l'exploitant n'est pas couvert ou que les positions sont indisponibles.
- Phrases d'un passage :
  - véhicule arrêté à sa zone d'arrêt courante (`STOPPED_AT`) : « 3 min, à Boulingrin » ;
  - véhicule en route (`IN_TRANSIT_TO`, `INCOMING_AT`) : « 3 min, vers Boulingrin » ;
  - véhicule sans zone d'arrêt courante, ou absente de l'index : « 3 min, véhicule localisé » ;
  - passage temps réel sans véhicule : « 8 min, véhicule non localisé » ;
  - passage théorique sans véhicule : « 25 min, horaire théorique, véhicule non localisé » ;
  - passage supprimé : « 14:32, supprimé ».
- Sans WebGL, le panneau dit « La carte ne peut pas s'afficher sur cet appareil. », sans le lien vers la liste des arrêts de la page ligne. Le texte des véhicules n'existe pas : leur sondage vit dans le module de carte. Les attentes restent dans la rangée.
- Un échec du module, du fond de carte ou du fichier de la ligne propose de réessayer, comme sur la page ligne. Hors ligne, rien de particulier : le sondage se suspend seul.

## Décisions de test

- Un bon test vérifie un comportement observable (réponse HTTP, texte rendu, attributs ARIA, données passées à la carte), jamais la structure interne. MapLibre n'est pas testé en unitaire.
- Fonction des véhicules : par `handleLineVehiclesRequest`, avec une `Request`, une horloge et un lecteur injectés, comme les tests existants. Cas : zone d'arrêt courante et statut, quai inconnu, flux sans quai, correspondance des quais illisible (réponse 200, `current_stop` null).
- Décodeur : la fixture `tcar-vehicles.pb` existante porte `stop_id` sur ses 151 véhicules et `current_status` sur 13 : statut absent lu comme `IN_TRANSIT_TO`.
- Affichage des véhicules : par `vehicleDisplay`, fonction pure existante, avec une mise au point. Cas : jointure par `trip_id`, autres véhicules masqués, étiquettes, passage supprimé, trajet listé deux fois, chaque phrase du texte, états couvert, ancien, indisponible et non couvert. Les tests sans mise au point passent sans modification.
- Page arrêt : par `StopBoardView`, avec une carte factice passée par la page. Cas : bouton du sens avec `aria-expanded`, une seule carte ouverte, étoile distincte, carte refermée au second appui.
- Panneau : par `MapPanelView`, existant. Cas : texte des passages hors zone live, messages d'état dans la zone live, absence du lien vers la liste des arrêts sans WebGL.
- Budget #27 : `pnpm perf:js` reste sous le seuil sur la page arrêt, sans fuite du chunk de la carte. Lighthouse accessibilité ≥ 95 sur la PR (label `lighthouse`).

## Hors périmètre

- Refermer la carte avec le bouton retour, état dans l'URL.
- Ouvrir cette carte depuis un favori par sens ou un favori d'arrêt.
- La vue « Par heure ».
- Une couverture des exploitants calculée par le pipeline : la réponse `covered: false` de l'API suffit.
- Distinguer un véhicule qui a déjà dépassé l'arrêt, nombre d'arrêts restants.
- Animation des véhicules ou recadrage continu.

## Notes

- Relevé du 9 décembre 2026 sur le flux TCAR : 178 véhicules, tous avec un `stop_id`, 39 avec `current_status` (tous à `STOPPED_AT`), aucun `INCOMING_AT`. Tous ces `stop_id` sont des quais (`location_type` 0) du GTFS statique. TNI vide à cette heure.
- Les shapes TCAR relient les arrêts en ligne droite : un véhicule, à sa position réelle, apparaît un peu à côté du tracé. Ce n'est pas un bug.
- Question ouverte : faut-il afficher le bouton de carte quand WebGL manque, alors que la carte ne s'ouvrira pas ? Recommandation : oui, le test WebGL n'est fait qu'au premier appui pour ne pas coûter à l'ouverture de la page.
- Aucun ADR : les choix prolongent les ADR 0004 et 0006 et la spec #30, et restent réversibles.

## Décisions du grill

### Décisions de l'usager

1. **Point d'entrée** : sur la page arrêt, vue « Par ligne », le libellé du sens devient un bouton de divulgation (`aria-expanded`, chevron) qui ouvre une carte sous la rangée. L'étoile des favoris reste à part.
2. **Couverture** : bouton sur toutes les lignes. Pour un exploitant sans positions (`covered: false`), la carte montre le tracé et l'arrêt avec « Cet exploitant ne publie pas la position de ses véhicules ». Aucun changement du pipeline pour la couverture.
3. **Véhicules dessinés** : seulement ceux des passages listés pour ce sens, par jointure de `tripId` avec `trip_id`, chacun avec une étiquette permanente de son attente, celle de la liste. Cadrage sur la zone d'arrêt et le véhicule du prochain passage.
4. **Texte sous la carte** : « 3 min, à Boulingrin » pour `STOPPED_AT`, « 3 min, vers Boulingrin » sinon. Un passage sans véhicule le dit. Hors de toute zone live (#26).
5. **API** : le décodeur garde `stop_id`, `current_stop_sequence` et `current_status`. L'API expose la zone d'arrêt courante, par inversion de la correspondance des quais, embarquée par la fonction des véhicules. Le client tire le nom de la zone d'arrêt de l'index de recherche.
6. **Composant** : une seule `LineMap` avec une mise au point, calques par `MapOverlay`, module chargé à la demande depuis la page arrêt dans le chunk de la carte.
7. **Hors périmètre** : bouton retour, ouverture depuis un favori, vue « Par heure ».

### Décisions prises seul

1. **Panneau** : le panneau de la page ligne est généralisé (lien vers la liste des arrêts facultatif, mise au point, hauteur fixe), plutôt qu'un panneau frère. La page arrêt l'enveloppe d'un chargement du fichier de la ligne.
2. **Une carte à la fois** : ouvrir un sens referme l'autre (limite des contextes WebGL, un seul sondage).
3. **Hauteur** : fixe, entre 16 et 24 rem selon l'écran.
4. **Vie de la carte ouverte** : elle suit les passages de la rangée et disparaît avec elle. Un sens en fin de service ouvre une carte sans véhicule, passages dits théoriques.
5. **Cadrage** : sur la zone d'arrêt à l'ouverture, puis une seule fois sur la zone et le premier véhicule suivi. Jamais de recadrage ensuite.
6. **Autres véhicules du sens** : masqués, pas estompés.
7. **Zone d'arrêt de la page** : calque distinct, plus visible, sans bulle.
8. **Jointure** : par `trip_id` quel que soit le temps réel du passage ; un passage supprimé n'a pas de véhicule ; un trajet listé deux fois prend la première attente.
9. **Textes** : « véhicule localisé » sans zone d'arrêt courante, « véhicule non localisé » pour un passage temps réel sans véhicule, « horaire théorique, véhicule non localisé » pour un passage théorique, « supprimé » pour un passage supprimé.
10. **Zone live** : elle n'annonce que l'état des positions. Les phrases et l'âge du relevé restent hors zone.
11. **Focus** : il reste sur le bouton du sens, qui porte `aria-controls`.
12. **Sans WebGL** : message seul, sans texte des véhicules, dont le sondage reste dans le module de carte.
13. **Compatibilité de l'API** : champ `current_stop` ajouté, `current_stop_sequence` non exposé. Une correspondance des quais illisible donne `current_stop` à null, jamais une 503.
14. **Attentes et noms** : calculés par la page et passés en données, pour que la carte n'importe aucune valeur de la page arrêt.
15. **ADR** : aucun.
