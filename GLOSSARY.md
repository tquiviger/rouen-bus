# Rouen Bus

Consultation des horaires et des prochains passages du réseau de transports en commun de la Métropole Rouen Normandie.

## Réseau

**Ligne** :
Service de transport identifié par un nom court (F1, T4, Métro) et une couleur.
_À éviter_ : route

**Exploitant** :
Entreprise qui opère une partie des lignes du réseau (TCAR, TAE, TNI).
_À éviter_ : opérateur, agence

**Zone d'arrêt** :
Lieu nommé où s'arrêtent une ou plusieurs lignes. C'est ce que l'usager appelle « l'arrêt ». Le GTFS en déclare une par exploitant pour un même lieu : une zone d'arrêt regroupe ces doublons et tous leurs quais.
_À éviter_ : station, stop

**Quai** :
Point d'arrêt physique d'une zone d'arrêt, généralement réservé à un sens.
_À éviter_ : poteau, arrêt (pour désigner le quai)

**Commune** :
Commune où se trouve une zone d'arrêt ou un terminus, déduite de sa position. Elle distingue les zones d'arrêt homonymes. Quelques arrêts sont hors de la Métropole.

**Lignes desservies** :
Lignes dont au moins un trajet passe par un quai de la zone d'arrêt, sur toute la période du GTFS.

## Parcours

**Sens** :
L'une des deux directions de circulation d'une ligne (`direction_id`), jamais déduite de la girouette. Un sens peut desservir plusieurs terminus. Son libellé reprend le nom de ses terminus d'arrivée principaux : « Technopôle ou Georges Braque ».
_À éviter_ : direction (pour désigner le sens)

**Terminus** :
Dernière zone d'arrêt d'un trajet, ou première pour le terminus de départ. Les terminus principaux d'un sens reçoivent au moins 10 % de ses trajets.
_À éviter_ : destination

**Girouette** :
Texte qui annonce le terminus à l'avant du véhicule (`trip_headsign`), avec la commune en majuscules : « Boulingrin ROUEN ». Il peut différer du nom de la zone d'arrêt terminus.
_À éviter_ : destination

**Branche** :
Partie d'un sens qui mène à un terminus donné, ou en part, quand ce sens en a plusieurs.

**Variante** :
Suite de zones d'arrêt desservies par des trajets d'un même sens. Un trajet partiel ou une branche forme une variante. Les variantes d'un sens se fusionnent en une seule liste d'arrêts ordonnée.

**Trajet** :
Parcours d'un véhicule d'un terminus à l'autre, à une heure donnée.
_À éviter_ : course, voyage

**Service** :
Ensemble des dates où circule un même groupe de trajets (`service_id`).
_À éviter_ : calendrier (pour désigner le service)

**Journée de service** :
Période d'exploitation rattachée à une date, qui peut se prolonger après minuit. Ses horaires comptent le temps écoulé depuis midi moins 12 h, heure de Paris : minuit en temps normal, 23:00 la veille au passage à l'heure d'été, 01:00 au passage à l'heure d'hiver.

## Horaires

**Passage** :
Moment où un trajet dessert une zone d'arrêt.
_À éviter_ : arrivée (sauf au terminus)

**Départ** :
Passage où l'usager peut monter. L'arrivée au terminus et un passage où la montée est interdite (`pickup_type` 1) ne sont pas des départs.

**Passage théorique** :
Passage tel que prévu par les horaires publiés.
_À éviter_ : horaire statique

**Passage temps réel** :
Passage dont l'heure est estimée d'après la position du véhicule.
_À éviter_ : live, direct

**Flux temps réel** :
Fichier GTFS-RT publié en continu par chaque exploitant, qui donne les passages temps réel de ses trajets. Son horodatage indique l'âge des données.
_À éviter_ : API temps réel

**Temps réel périmé** :
Temps réel d'une zone d'arrêt qui n'est plus fiable en entier : le flux d'un de ses exploitants a plus de 2 minutes, d'après son horodatage, ou est en panne alors que d'autres répondent. Seuls les passages des flux à jour sont affichés : les départs des autres exploitants reprennent leur horaire théorique, avec une mention. L'âge d'un flux compte aussi le temps passé en cache.
_À éviter_ : obsolète, expiré

**Passage supprimé** :
Départ qui n'aura pas lieu : trajet supprimé en entier, ou quai que le trajet ne dessert pas. Il reste affiché à son horaire, barré, avec la mention « supprimé ».
_À éviter_ : annulé

**Retard** :
Écart entre un passage temps réel et le passage théorique correspondant. Une avance est un retard négatif.

**Prochain passage** :
Départ à venir à partir de l'instant présent, y compris un trajet de la journée de service de la veille encore en cours après minuit.

**Fin de service** :
État d'un sens à une zone d'arrêt dont le prochain passage est le premier de sa journée de service et tombe dans une heure ou plus. L'écran donne alors l'heure de reprise.

**Point de départ** :
Zone d'arrêt où commencent les trajets d'une ligne dans un sens. Les arrivées de l'autre sens n'y étant pas des départs, la ligne n'y affiche qu'un sens.

## Véhicules

**Véhicule** :
Bus, tram ou rame de métro qui réalise un trajet.
_À éviter_ : bus (pour désigner tous les véhicules)

**Position de véhicule** :
Dernier emplacement connu d'un véhicule en circulation, avec son cap et l'heure du relevé.
_À éviter_ : position GPS, localisation

**Zone d'arrêt courante** :
Zone d'arrêt où un véhicule est arrêté, ou sinon la prochaine qu'il va desservir. L'exploitant la publie avec la position de véhicule.
_À éviter_ : arrêt actuel, prochain arrêt

**Véhicule suivi** :
Véhicule qui réalise le trajet de l'un des prochains passages affichés pour un sens à une zone d'arrêt.
_À éviter_ : véhicule attendu, bus suivi

## Favoris

**Favori d'arrêt** :
Zone d'arrêt suivie par l'usager, affichée avec toutes ses lignes.

**Favori par sens** :
Ligne et sens suivis par l'usager à une zone d'arrêt donnée.

## Alertes trafic

**Alerte trafic** :
Message publié par le réseau sur une perturbation en cours ou à venir : travaux, déviation, arrêt non desservi, interruption. Elle vise des lignes, des zones d'arrêt ou tout le réseau, et s'applique sur une ou plusieurs périodes.
_À éviter_ : info trafic, perturbation (pour désigner le message), service alert

**Alerte réseau** :
Alerte trafic qui ne vise aucune ligne ni zone d'arrêt précise, seulement un exploitant ou tout le réseau.

**Déviation** :
Itinéraire de remplacement emprunté par une ligne pendant une perturbation. Certaines zones d'arrêt de son parcours habituel ne sont alors plus desservies.
_À éviter_ : détour
## Hors ligne

**Date des données** :
Jour où l'app a récupéré les horaires publiés. Elle date ce que l'usager consulte, en ligne comme hors ligne.
_À éviter_ : date de mise à jour, version

**Période de validité** :
Intervalle de dates couvert par les horaires publiés. Après sa fin, ces horaires ne donnent plus aucun passage.

**Copie hors ligne** :
Horaires enregistrés sur l'appareil pour être consultés sans réseau : ceux des favoris, avec ce qu'il faut pour la recherche. Elle porte une seule date des données.
_À éviter_ : cache, données hors ligne

**Hors ligne** :
État de l'app quand elle affiche la copie hors ligne faute de réseau. Le temps réel est alors indisponible.
_À éviter_ : déconnecté, mode avion
## Proximité

**Position de l'usager** :
Point où le navigateur situe l'usager, à sa demande. Elle ne quitte jamais l'appareil.
_À éviter_ : localisation, adresse

**Distance** :
Distance à vol d'oiseau entre la position de l'usager et la position de référence d'une zone d'arrêt. Ce n'est pas le trajet à pied.
_À éviter_ : distance à pied, temps de marche

**Arrêt à proximité** :
L'une des cinq zones d'arrêt les plus proches de la position de l'usager, à 1 km au plus.
_À éviter_ : arrêt proche, autour de moi
## Carte

**Tracé** :
Chemin géographique suivi par les trajets d'une ligne dans un sens. Quand l'exploitant ne publie pas le chemin réel, le tracé relie les zones d'arrêt en ligne droite, dans l'ordre du parcours.
_À éviter_ : shape, itinéraire

**Fond de carte** :
Image des rues et des lieux sur laquelle la carte dessine tracés et zones d'arrêt.
_À éviter_ : tuiles (pour désigner le fond de carte)
