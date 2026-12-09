# Spec #30 : position des véhicules en temps réel

## Problème

Sur la page d'une ligne, l'usager voit le tracé et les zones d'arrêt (#29), mais pas où se trouvent les véhicules. Il ne sait pas si son bus approche ni s'il circule encore. Les prochains passages d'une zone d'arrêt donnent une heure, pas une position.

## Solution

La carte de la page ligne affiche les véhicules en circulation sur cette ligne, aux couleurs de la ligne, orientés selon leur cap. Les positions se rafraîchissent toutes les 30 s tant que la carte est visible. Un texte sous la carte résume l'état : nombre de véhicules, âge du relevé, ou raison de leur absence. Toucher un véhicule affiche son sens et l'âge de sa position.

Les flux existent pour les exploitants TCAR et TNI. Les lignes TAE n'ont pas de flux : la carte l'indique au lieu d'afficher une carte vide sans explication.

## Récits utilisateur

1. En tant qu'usager, je veux voir les véhicules de la ligne sur sa carte, pour savoir où se trouve le prochain.
2. En tant qu'usager, je veux que chaque véhicule porte la couleur de sa ligne, pour le reconnaître d'un coup d'œil.
3. En tant qu'usager, je veux voir dans quelle direction roule un véhicule, pour distinguer les deux sens.
4. En tant qu'usager, je veux que les positions se mettent à jour seules, pour suivre l'approche du véhicule sans recharger la page.
5. En tant qu'usager, je veux savoir de quand date la position affichée, pour juger si je peux m'y fier.
6. En tant qu'usager, je veux toucher un véhicule pour connaître son sens et l'âge de sa position.
7. En tant qu'usager d'une ligne TAE, je veux un message qui dit que la position des véhicules n'est pas publiée pour cette ligne, pour ne pas croire à une panne.
8. En tant qu'usager, je veux un message quand aucun véhicule n'est signalé sur la ligne, pour comprendre qu'une carte sans véhicule n'est pas une erreur.
9. En tant qu'usager, je veux être averti quand les positions sont anciennes, pour ne pas prendre un véhicule figé pour un véhicule à l'arrêt.
10. En tant qu'usager, je veux un message quand les positions sont indisponibles, et garder le reste de la page utilisable.
11. En tant qu'usager du métro, je veux voir les rames comme les bus, pour suivre ma ligne quel que soit le mode.
12. En tant qu'usager sur mobile, je veux que le suivi s'arrête quand l'onglet est en arrière-plan, pour économiser ma batterie et mes données.
13. En tant qu'usager pressé, je veux que la page ligne s'affiche aussi vite qu'avant, pour que la carte et ses véhicules ne ralentissent pas l'accès aux horaires.
14. En tant qu'usager d'un lecteur d'écran, je veux un résumé textuel du nombre de véhicules et de l'âge du relevé, pour accéder à l'information sans la carte.
15. En tant qu'usager, je ne veux pas voir de véhicule fantôme resté sur la carte des heures après son dernier relevé.
16. En tant que mainteneur, je veux que les appels aux flux restent mutualisés par un cache, pour ne pas surcharger l'API de la Métropole.

## Décisions d'implémentation

### Source des données

- Deux flux GTFS-RT VehiclePositions : TCAR (chemin `vehicle-tc-tr`) et TNI (chemin `vehicule-tc-tr`, orthographe différente). Pas de flux TAE : l'API répond 204.
- Lecture par la même fonction serverless que le temps réel des zones d'arrêt (ADR 0001), et non depuis le navigateur. L'API renvoie l'origine reçue dans `Access-Control-Allow-Origin`, contrairement à ce que dit l'ADR 0001. Le proxy reste retenu : il mutualise les appels par un cache, garde le décodage protobuf hors du front (ADR 0004) et ne dépend pas d'un comportement CORS non documenté.
- Le décodage vit dans `packages/realtime`, avec `pbf` et un lecteur écrit à la main limité aux champs utiles (ADR 0004) : `header.timestamp`, `trip.trip_id`, `trip.route_id`, `trip.direction_id`, `position.latitude`, `position.longitude`, `position.bearing`, `timestamp`, `vehicle.id`. #126 y ajoute `stop_id`, `current_stop_sequence` et `current_status`.
- `direction_id` est omis du flux quand il vaut 0 : le lecteur le lit comme 0 par défaut. Ce défaut correspond au GTFS statique pour les 150 véhicules mesurés.

### Lecteur de flux

- La logique de cache, de délai et d'échec de `createRealtimeReader` (cache 20 s, délai 3 s, échec gardé 5 s, lectures simultanées partagées) devient générique sur le type de flux. Elle sert deux lecteurs : TripUpdates (inchangé) et VehiclePositions.
- Le lecteur VehiclePositions ne connaît que TCAR et TNI.

### API

- Un endpoint par ligne : `GET /api/lines/{lineId}/vehicles`, où `lineId` est l'identifiant d'URL de la ligne (`tcar-91`). Une ligne compte au plus une vingtaine de véhicules (22 pour le métro au relevé) : la réponse reste petite et chaque ligne a sa propre entrée dans le cache du CDN.
- Écartés : un endpoint réseau unique (réponse jusqu'à dix fois plus grosse pour n'en afficher qu'une ligne) et un filtre par emprise (clés de cache imprévisibles, sans usage tant que seule la page ligne a une carte).
- Le pipeline produit une correspondance ligne vers `route_id` et exploitant, embarquée dans la fonction comme la correspondance des quais.
- La fonction filtre les véhicules par `route_id`, présent sur tous les véhicules mesurés. Elle ne lit que le flux de l'exploitant de la ligne.
- Une position relevée il y a plus de 2 min (`STALE_AFTER_SECONDS`, #15) est retirée de la réponse. Au relevé, 5 véhicules sur 150 dépassaient ce seuil, dont 3 de plus de 10 min.
- Forme de la réponse :

  ```ts
  type LineVehicles = {
    generated_at: number; // secondes POSIX
    covered: boolean; // false : aucun flux pour l'exploitant de la ligne (TAE)
    status: "live" | "stale" | "unavailable"; // feedStatus de #15 ; "unavailable" si non couverte
    feed: { operator: "TCAR" | "TNI"; ok: boolean; timestamp: number | null; age: number | null } | null;
    vehicles: {
      vehicle_id: string;
      trip_id: string;
      direction_id: 0 | 1;
      lat: number; // arrondi à 5 décimales
      lon: number;
      bearing: number | null; // degrés, absent pour 2 véhicules sur 150 au relevé
      timestamp: number; // heure du relevé, secondes POSIX
    }[];
  };
  ```

  #126 ajoute à chaque véhicule `current_stop`, sa zone d'arrêt courante (`docs/specs/126-carte-vehicules-arret.md`).

- Cache HTTP aligné sur l'endpoint des zones d'arrêt : `s-maxage=20, stale-while-revalidate=40` si `live`, `s-maxage=10` sinon, `s-maxage=300` pour une ligne inconnue (404). Une ligne non couverte répond 200 avec `s-maxage=3600`.

### Client

- Les véhicules sont une couche de la carte de la page ligne (#29). Leur code vit dans le module chargé à la demande avec la carte : le JavaScript initial de la page ligne ne change pas (budget #27).
- Rendu en couche GeoJSON de MapLibre (cercle à la couleur de la ligne, flèche orientée selon le cap), pas en marqueurs DOM. Sans cap, le cercle n'a pas de flèche.
- Interrogation toutes les 30 s par `startTicker`, seulement onglet visible. Le flux source est régénéré toutes les 60 s environ (horodatage d'en-tête mesuré à 18:31:35, 18:32:35 puis 18:33:35) : 30 s suffit, interroger plus souvent n'apporte rien. Une ligne non couverte n'est demandée qu'une fois.
- Les positions sautent d'un relevé au suivant, sans interpolation.
- État affiché par le résumé textuel, sous la carte, annoncé poliment aux lecteurs d'écran :
  - `live` : « 12 véhicules en circulation. Positions relevées il y a 40 s. »
  - `live` sans véhicule : « Aucun véhicule signalé sur cette ligne pour le moment. »
  - `stale` (âge serveur, en-tête `Age` et temps écoulé côté client, comme `stopRealtimeStatus`) : véhicules estompés, « Positions anciennes, relevées il y a 3 min. »
  - `unavailable` : véhicules retirés, « Positions des véhicules indisponibles. »
  - non couverte : « La position des véhicules n'est pas publiée pour cette ligne. »
- Toucher un véhicule ouvre une bulle : « Vers <terminus du sens> », « Position relevée il y a 35 s ». Le terminus vient des données de la ligne déjà chargées, par `direction_id`.

## Décisions de test

- Un bon test vérifie un comportement observable (réponse HTTP, texte affiché, données passées à la carte), pas la structure interne.
- Décodeur : un instantané réel du flux TCAR en fixture, comme `tcar.pb` pour TripUpdates. Cas : `direction_id` absent lu comme 0, cap absent, flux vide (TNI le soir : en-tête seul, 13 octets).
- Lecteur générique : les tests existants de `createRealtimeReader` passent sans modification, et un test vérifie le lecteur VehiclePositions avec un `fetch` simulé.
- Endpoint : appel du handler avec une `Request`, horloge et lecteur injectés, comme les tests de l'endpoint des zones d'arrêt. Cas : filtrage par ligne, positions de plus de 2 min retirées, ligne TAE non couverte, ligne inconnue, flux en panne, en-têtes de cache.
- Client : fonction pure qui transforme une réponse et son âge en résumé textuel et en état des véhicules (affichés, estompés, retirés), testée sans carte. La couche MapLibre n'est pas testée en unitaire.
- Budget #27 : `pnpm perf:js` reste sous le seuil sur `/ligne/tcar-90`.

## Hors périmètre

- Véhicules sur une carte du réseau entier ou sur la page d'une zone d'arrêt.
- Animation ou interpolation entre deux relevés.
- Suivi d'un véhicule, centrage automatique de la carte.
- Terminus exact par trajet (la bulle donne celui du sens), taux d'occupation, identifiant visible du véhicule.
- Lignes TAE : rien tant que la Métropole ne publie pas de flux.

## Notes

- Dépend de #29 (carte de la page ligne, MapLibre chargé à la demande). Les choix de #29 (tuiles, style, chargement) s'appliquent tels quels.
- Mesures du 8 décembre 2026 vers 18:32 UTC : TCAR 200, 15,7 Ko, 150 véhicules, 21 lignes. Tous les `trip_id`, `route_id`, `direction_id` et `stop_id` se retrouvent dans le GTFS statique. `current_stop_sequence` et `stop_id` présents partout, `current_status` sur 13 véhicules. Ni `label` ni plaque. TNI 200, 13 octets, aucun véhicule à cette heure. TAE 204.
- 95 véhicules sur 148 avaient bougé entre deux relevés à 36 s d'écart.
- L'ADR 0001 affirme que les flux ne renvoient pas d'en-têtes CORS. C'est inexact pour ces flux, sans changer la décision. À corriger par un nouvel ADR seulement si l'architecture évolue.
- Question ouverte : si TNI reste vide en journée, ses lignes doivent-elles être traitées comme non couvertes ? Recommandation : non, garder « Aucun véhicule signalé » et vérifier en journée lors de l'implémentation.

## Décisions du grill

1. **Où afficher les véhicules** : sur la carte de la page ligne uniquement, pour cette ligne seule.
2. **Lecture des flux** : par la fonction serverless, pas depuis le navigateur, malgré un CORS permissif constaté.
3. **Exploitants** : TCAR et TNI. TAE est « non couverte », avec un message dédié.
4. **Vocabulaire** : « véhicule » et « position de véhicule » entrent au glossaire.
5. **Forme de l'API** : un endpoint par ligne, plutôt qu'un endpoint réseau ou un filtre par emprise.
6. **Filtrage** : par `route_id` du flux. Le `trip_id` sert au sens.
7. **Péremption** : positions de plus de 2 min retirées par le serveur. Statuts `live`, `stale`, `unavailable` de #15 réutilisés pour le flux, avec les mêmes calculs d'âge côté client.
8. **Rafraîchissement** : 30 s côté client, cache de 20 s côté fonction et CDN. Le flux source change toutes les 60 s environ.
9. **Rendu** : couche GeoJSON dans le module de la carte chargé à la demande. Aucun impact sur le JavaScript initial.
10. **Accessibilité** : résumé textuel sous la carte, qui porte aussi les messages d'état.
11. **Détail au toucher** : sens et âge de la position, sans identifiant de véhicule.
12. **ADR** : aucun. Les choix prolongent les ADR 0001 et 0004 et restent réversibles.
