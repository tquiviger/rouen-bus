# Spec : alertes trafic (#31)

## Problem Statement

L'usager consulte les horaires d'une ligne ou les prochains passages d'une zone d'arrêt sans savoir qu'une perturbation est en cours. Une déviation, un arrêt non desservi ou une interruption ne se voit pas dans les horaires théoriques. L'usager attend alors un bus qui ne passera pas à cet arrêt.

Le réseau publie un flux GTFS-RT ServiceAlerts, mais ce flux est vide à chaque relevé. On ne connaît donc pas encore la forme réelle de ses alertes.

## Solution

Quand le réseau publie une alerte trafic active, l'app l'affiche en bandeau là où l'usager en a besoin : sur la page de chaque ligne visée, sur la page de chaque zone d'arrêt visée ou desservie par une ligne visée, et sur l'accueil pour les favoris concernés et les alertes réseau.

Sans alerte, ou si le flux est en panne, rien ne s'affiche. L'app n'affirme jamais « aucune perturbation » : un flux vide ne le prouve pas.

Le développement attend un premier échantillon réel du flux. Une sonde quotidienne relève le flux et signale sur l'issue sa première réponse non vide. Les tranches suivantes s'appuient sur cet échantillon.

## User Stories

1. En tant qu'usager, je veux voir un bandeau sur la page d'une ligne déviée, afin de savoir avant de partir que son parcours change.
2. En tant qu'usager, je veux voir sur la page d'une zone d'arrêt les alertes qui la visent, afin de savoir si mon arrêt est déplacé ou non desservi.
3. En tant qu'usager, je veux voir sur la page d'une zone d'arrêt les alertes des lignes qui la desservent, afin d'apprendre une perturbation sans ouvrir chaque ligne.
4. En tant qu'usager, je veux voir sur l'accueil quels favoris sont touchés par une alerte, afin de le savoir dès l'ouverture de l'app.
5. En tant qu'usager, je veux voir les alertes réseau en tête de l'accueil, afin de connaître une grève ou une interruption générale.
6. En tant qu'usager, je veux lire un titre court et la nature de la perturbation (déviation, arrêt non desservi, service réduit), afin de juger d'un coup d'œil si elle me concerne.
7. En tant qu'usager, je veux déplier le bandeau pour lire le détail, afin de connaître les arrêts de report ou l'itinéraire de déviation.
8. En tant qu'usager, je veux savoir jusqu'à quand l'alerte s'applique quand le réseau le publie, afin de savoir si elle me concerne demain.
9. En tant qu'usager, je veux suivre le lien publié par le réseau quand il y en a un, afin de consulter le plan de déviation.
10. En tant qu'usager, je veux lire l'alerte en français, afin de la comprendre sans traduction.
11. En tant qu'usager, je ne veux voir que les alertes actives maintenant, afin de ne pas confondre des travaux du mois prochain avec la situation du jour.
12. En tant qu'usager, je veux que plusieurs alertes sur une même page restent lisibles, rangées de la plus grave à la moins grave.
13. En tant qu'usager, je veux que la page s'affiche normalement si le flux d'alertes est en panne, afin de toujours accéder aux horaires.
14. En tant qu'usager, je ne veux pas lire « aucune perturbation » quand l'app n'en sait rien, afin de ne pas être induit en erreur.
15. En tant qu'usager, je veux que le bandeau soit annoncé aux lecteurs d'écran, afin d'accéder à l'information sans la voir.
16. En tant que mainteneur, je veux être prévenu sur l'issue quand le flux publie sa première alerte, afin de reprendre le développement sur des données réelles.
17. En tant que mainteneur, je veux garder un échantillon réel du flux comme fixture, afin de tester la correspondance des identifiants sur la forme publiée.
18. En tant que mainteneur, je veux qu'une alerte visant des identifiants inconnus soit ignorée et comptée dans les logs, afin de repérer un changement de format du réseau.

## Implementation Decisions

### État du flux

- Relevés du flux `info-transport` (`provider=ASTUCE`, `dataFormat=gtfs-rt`) le 8 décembre 2026, vers 19 h 32 puis vers 19 h 50 (heure de Paris) : HTTP 204, corps vide. Mêmes réponses avec `provider=TCAR`, `TAE` et `TNI`, et avec les formats `siri`, `siri-lite`, `json` et `xml`.
- Une requête HEAD répond 200 avec un `Last-Modified` récent : le producteur tourne, mais ne publie aucune alerte.
- Les flux TripUpdates des trois exploitants répondent 200 au même moment et ne contiennent aucune entité `alert`.
- data.gouv.fr ne liste aucune autre ressource d'alertes : seulement ce flux ServiceAlerts, les TripUpdates, les VehiclePositions et le GTFS.

### Décision : parquer derrière une sonde

- Seule la sonde est développée maintenant. Les autres tranches attendent un échantillon réel non vide.
- Raison : la correspondance des `informed_entity` vers les lignes et les zones d'arrêt est le cœur du risque. Sans échantillon, on ne sait pas si le réseau renseigne `route_id`, `stop_id`, `agency_id` ou seulement du texte, ni sous quelle forme d'identifiant. Livrer la chaîne complète sur des fixtures écrites à la main ne montrerait rien à l'usager et coûterait une requête de fonction par page vue.
- La sonde est un workflow GitHub Actions planifié une fois par jour. Il télécharge le flux, décode les entités et, à la première réponse non vide, joint le fichier brut au run et commente l'issue #31. Il ne commente qu'une fois.

### Lecture du flux

- Le décodage des alertes rejoint `packages/realtime`, avec `pbf` et un lecteur écrit à la main, comme le prévoit l'ADR 0004. Il lit `active_period`, `informed_entity` (`agency_id`, `route_id`, `stop_id`, `trip.route_id`), `cause`, `effect`, `url`, `header_text` et `description_text`.
- Un seul flux : `provider=ASTUCE`. Les variantes par exploitant répondent pareil et data.gouv.fr ne publie que celle-ci.
- Une réponse 204 ou un corps vide vaut « aucune alerte », pas un échec. Un délai dépassé (3 s) ou une erreur HTTP vaut échec.
- Le lecteur garde le flux 60 s par instance, et 10 s après un échec. Les alertes changent rarement.

### Fonction `GET /api/alerts`

- Une fonction renvoie toutes les alertes actives du réseau, déjà traduites en identifiants de l'app. Le réseau compte quelques dizaines d'alertes au plus : une seule réponse sert l'accueil, les pages ligne et les pages arrêt, et le CDN la partage entre tous les visiteurs.
- Forme de la réponse :

  ```ts
  interface TrafficAlerts {
    generated_at: number; // secondes POSIX
    ok: boolean; // false : flux en échec, alerts est vide
    alerts: TrafficAlert[]; // triées par gravité de l'effet, puis par début
  }
  interface TrafficAlert {
    id: string;
    effect: AlertEffect; // libellé français choisi par le front
    header: string;
    description: string | null;
    url: string | null;
    active_until: number | null; // fin de la période active, secondes POSIX
    network: boolean; // alerte réseau
    lines: string[]; // Line.id
    stop_areas: string[]; // StopArea.id
  }
  ```

- En-têtes de cache : `public, s-maxage=60, stale-while-revalidate=120` ; `public, s-maxage=10` quand le flux est en échec.
- La fonction ne lit pas le GTFS. Le build produit un fichier de correspondance : `route_id` vers `Line.id`, `stop_id` (quai et zone d'arrêt du GTFS) vers `StopArea.id`, `agency_id` vers exploitant. Il s'ajoute aux `includeFiles` de la fonction, comme le fichier des quais.

### Correspondance des `informed_entity`

- `route_id` seul : vise la ligne.
- `stop_id` seul : vise la zone d'arrêt qui contient ce quai ou cette zone d'arrêt du GTFS.
- `route_id` et `stop_id` : vise la ligne et la zone d'arrêt.
- `trip` : seul son `route_id` compte.
- `agency_id` seul, ou entité vide : alerte réseau.
- Identifiant inconnu : l'entité est ignorée et comptée dans les logs. Une alerte dont aucune entité ne se traduit et qui n'est pas une alerte réseau n'est pas renvoyée.

### Période et langue

- Une alerte est active si l'heure courante tombe dans une de ses `active_period`, ou si elle n'en a aucune. Une période sans fin reste ouverte. Une alerte à venir n'est pas renvoyée.
- `active_until` est la fin de la période en cours, `null` si elle est ouverte.
- Texte : la traduction `fr`, sinon celle sans langue, sinon la première. Une alerte sans `header_text` prend les 80 premiers caractères de sa description.
- `cause` n'est pas affichée : le titre la donne déjà. `severity_level` n'est pas lu.

### Effets et gravité

Libellés et ordre de gravité, du plus grave au moins grave :

| Effet GTFS-RT | Libellé |
| --- | --- |
| `NO_SERVICE` | Interrompu |
| `STOP_MOVED` | Arrêt déplacé |
| `DETOUR` | Déviation |
| `REDUCED_SERVICE` | Service réduit |
| `SIGNIFICANT_DELAYS` | Retards importants |
| `MODIFIED_SERVICE`, `ADDITIONAL_SERVICE` | Service modifié |
| autres | Information |

### Affichage

- Page ligne : alertes qui visent la ligne, sous l'en-tête.
- Page arrêt : alertes qui visent la zone d'arrêt ou une de ses lignes desservies, sous l'en-tête, avant les passages.
- Accueil : alertes réseau en tête. Chaque favori touché porte un indicateur avec le libellé de l'effet le plus grave ; un clic mène à la page qui détaille l'alerte.
- Le bandeau montre le libellé de l'effet, le titre et, s'il est connu, « jusqu'au <date> ». Il se déplie pour la description et le lien. Le bandeau est une région `role="status"` : il est annoncé sans voler le focus.
- Le front charge les alertes à l'ouverture de la page et toutes les 5 minutes tant que l'onglet est visible. Une réponse en échec ou absente n'affiche rien.
- La sélection des alertes d'une page est une fonction pure de `packages/core` : elle prend la réponse et une ligne, une zone d'arrêt avec ses lignes desservies, ou la liste des favoris.

### Décisions du grill

1. Le flux est vide (HTTP 204) à chaque relevé du 8 décembre 2026 : on parque, avec une sonde quotidienne qui prévient sur l'issue. Pas de livraison de la chaîne sur fixtures seules.
2. Un seul flux `provider=ASTUCE`. Un 204 vaut « aucune alerte ».
3. Décodage dans `packages/realtime`, lecteur écrit à la main (ADR 0004). Pas de nouvel ADR : la fonction et le fichier de correspondance suivent le schéma de l'ADR 0001.
4. Une fonction réseau `GET /api/alerts` plutôt que des alertes ajoutées à la réponse temps réel de chaque zone d'arrêt : une réponse partagée par le CDN sert les trois pages, et la page ligne n'appelle pas le temps réel.
5. La traduction en identifiants de l'app se fait dans la fonction, avec un fichier produit au build. Le front ne connaît pas les `route_id`.
6. Une alerte visant une ligne s'affiche aussi sur les zones d'arrêt qu'elle dessert.
7. `agency_id` seul ou entité vide : alerte réseau, affichée sur l'accueil seulement.
8. Seules les alertes actives sont affichées. Pas de calendrier des alertes à venir.
9. Libellé de l'effet affiché, cause ignorée.
10. Aucun message « aucune perturbation », ni d'erreur visible quand le flux est en panne.
11. Cache : 60 s dans la fonction et au CDN, rafraîchissement du front toutes les 5 minutes.

## Testing Decisions

- Un bon test passe par l'interface publique et vérifie un comportement observable : la réponse HTTP de la fonction, le rendu d'un bandeau. Il ne dépend ni des champs internes du lecteur ni de la structure des composants.
- Seam principal : le handler de `GET /api/alerts`, de `Request` à `Response`, avec un `fetch` injecté qui sert des fixtures protobuf, une correspondance d'identifiants en mémoire et une horloge fixe. Il couvre le décodage, la période active, la langue, la correspondance, le tri, le 204 et le délai dépassé.
- Les fixtures sont d'abord écrites à la main avec `pbf`. L'échantillon réel relevé par la sonde s'y ajoute et devient le test de référence de la correspondance.
- Seam du front : la fonction de sélection des alertes d'une page, puis les composants bandeau et indicateur de favori avec Testing Library.
- Le fichier de correspondance est testé dans `packages/pipeline`, sur un GTFS réduit.
- Précédents : les tests du handler temps réel et du décodeur TripUpdates dans `packages/realtime`, les tests de pages du front.

## Out of Scope

- Notifications push ou e-mail.
- Alertes à venir et historique.
- Prise en compte des alertes dans les horaires : un arrêt non desservi par une déviation n'est pas barré dans les passages. Les passages supprimés restent ceux des TripUpdates.
- Alertes visant un trajet précis.
- Lecture d'une autre source que le flux GTFS-RT, comme le site du réseau.
- Traduction des alertes dans une autre langue.

## Further Notes

- Si la sonde ne voit rien en 3 mois, fermer l'issue comme non réalisable et en rouvrir une si le réseau annonce le flux. Recommandation : oui.
- Si l'échantillon réel ne renseigne aucun identifiant, seulement du texte, afficher ces alertes comme alertes réseau sur l'accueil. Recommandation : oui, et revoir la spec avant les tranches d'affichage.
- Écrire au gestionnaire du jeu de données sur data.gouv.fr pour demander si le flux est alimenté. Recommandation : oui, une discussion publique sur la page du jeu de données.
