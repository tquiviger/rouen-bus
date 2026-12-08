# Spec #33 : PWA, installation et horaires hors ligne

## Problème

L'usager consulte ses horaires à l'arrêt, souvent avec un réseau faible ou absent : métro, sous-sol, campagne, forfait épuisé. Sans réseau, l'app ne s'ouvre pas. Avec un réseau lent, elle reste bloquée sur le chargement. L'app est déjà installable (manifeste de #28), mais une fois installée elle ne fonctionne qu'en ligne.

## Solution

L'app installée ou ouverte dans le navigateur démarre sans réseau. Elle affiche les horaires théoriques des favoris de l'usager, depuis une copie hors ligne mise à jour à chaque visite en ligne. Un bandeau indique qu'elle est hors ligne, la date des données de la copie et la fin de leur période de validité. Le temps réel reste réservé au mode en ligne. Une nouvelle version de l'app s'installe en silence et s'active quand l'usager quitte l'app.

## User stories

1. En tant qu'usager, je veux ouvrir l'app sans réseau, pour consulter mes horaires dans le métro.
2. En tant qu'usager, je veux voir les prochains passages de mes favoris d'arrêt hors ligne, pour savoir quand passe mon bus.
3. En tant qu'usager, je veux voir les prochains passages de mes favoris par sens hors ligne, pour suivre mon trajet habituel.
4. En tant qu'usager, je veux ouvrir la page arrêt d'un favori hors ligne, pour voir tous ses départs de la journée.
5. En tant qu'usager, je veux consulter la grille horaire de la ligne d'un favori par sens hors ligne, pour prévoir un trajet plus tard.
6. En tant qu'usager, je veux chercher une ligne ou un arrêt hors ligne, pour retrouver un favori par son nom.
7. En tant qu'usager, je veux savoir clairement que l'app est hors ligne, pour ne pas confondre horaire théorique et temps réel.
8. En tant qu'usager, je veux voir la date des données affichées hors ligne, pour juger si elles sont encore fiables.
9. En tant qu'usager, je veux être prévenu quand la copie a plus de 7 jours, pour vérifier les horaires dès que j'ai du réseau.
10. En tant qu'usager, je veux un message clair après la fin de la période de validité de la copie, plutôt qu'une liste vide.
11. En tant qu'usager, je veux comprendre pourquoi un arrêt non favori ne s'affiche pas hors ligne, et comment l'avoir la prochaine fois.
12. En tant qu'usager, je veux que l'app reste rapide avec un réseau lent, sans attendre indéfiniment une réponse qui ne vient pas.
13. En tant qu'usager, je veux toujours voir les horaires du jour quand j'ai du réseau, jamais ceux d'une copie ancienne.
14. En tant qu'usager, je veux qu'un favori ajouté soit disponible hors ligne sans autre action de ma part.
15. En tant qu'usager, je veux qu'un favori retiré ne prenne plus de place sur mon appareil.
16. En tant qu'usager, je veux que le temps réel reprenne seul dès que le réseau revient.
17. En tant qu'usager, je veux que l'app ne se recharge jamais sous mes yeux pour une mise à jour.
18. En tant qu'usager, je veux profiter de la dernière version de l'app au lancement suivant, sans rien faire.
19. En tant qu'usager sur iPhone, je veux ajouter l'app à l'écran d'accueil et la retrouver hors ligne, même après une semaine sans l'ouvrir.
20. En tant qu'usager, je veux que la copie hors ligne occupe peu de place, pour ne pas encombrer mon téléphone.
21. En tant que mainteneur, je veux que le rafraîchissement quotidien des données reste un simple déploiement, sans étape propre au hors ligne.
22. En tant que mainteneur, je veux que l'app reste sous les budgets de #27 (Lighthouse ≥ 95, JS initial < 150 Ko gzip) avec le service worker.
23. En tant que mainteneur, je veux que `pnpm dev` fonctionne sans service worker, pour ne pas servir de vieux fichiers pendant le développement.

## Décisions d'implémentation

### Service worker

- Un service worker écrit à la main en TypeScript, compilé par Vite au build, servi à `/sw.js` sans hash. Voir l'ADR 00XX. Aucune dépendance ajoutée.
- Un plugin Vite inscrit dans le service worker la liste des fichiers du build à précacher, avec une révision par fichier. Le nom du cache de shell change avec cette liste, donc à chaque déploiement (le JS embarque la date des données de #28).
- Précache : `index.html`, JS et CSS de `/assets`, polices, manifeste, icônes. Exclus : `/data`, `design.html`, l'image Open Graph.
- Enregistré seulement en build (`vite build`, `vite preview`, Vercel), après l'événement `load`, pour ne pas peser sur Lighthouse. Le code d'enregistrement tient en moins de 1 Ko dans le bundle initial ; le reste est chargé à la demande.

### Routage des requêtes

Une fonction pure décide la stratégie à partir de l'URL et du mode de la requête :

| Requête | Stratégie |
|---|---|
| Navigation (hors `/api`, `/data`, `/assets` et chemins à extension) | `index.html` précaché, réseau si absent |
| `/assets/*`, fichiers précachés | Cache d'abord |
| `/data/*` | Réseau d'abord, délai de 4 s, puis copie hors ligne si le fichier y est |
| `/api/*` (temps réel) | Non intercepté : jamais mis en cache par le service worker |
| Autre | Non intercepté |

- Le stale-while-revalidate est écarté pour `/data` : il afficherait en ligne les horaires de la veille et mélangerait deux versions du GTFS.
- Une réponse servie depuis la copie porte un en-tête qui le signale. Les chargeurs de données s'en servent pour passer l'app à l'état hors ligne, même quand `navigator.onLine` reste vrai sur un réseau inutilisable.
- Sans réseau et sans le fichier dans la copie, la requête échoue comme aujourd'hui : `fetch` rejette, et l'état « Connexion indisponible » de #25 s'affiche.

### Copie hors ligne

- Contenu : `meta.json`, `search-index.json`, `service-dates.json`, le fichier de départs de chaque zone d'arrêt citée par un favori (d'arrêt ou par sens), le fichier de ligne de chaque favori par sens. Rien d'autre : pas de mise en cache opportuniste des pages visitées.
- La page remplit la copie, pas le service worker : les favoris sont dans le stockage local, que le service worker ne lit pas. Un module chargé à la demande, après le premier affichage et en ligne seulement, calcule la liste des fichiers et la synchronise.
- Une copie par date des données, dans un cache nommé d'après `generatedAt` de `meta.json` lu sur le réseau. Une nouvelle date des données déclenche le téléchargement de tous les fichiers dans un nouveau cache, puis la suppression de l'ancien. Un échec en cours de route garde l'ancienne copie intacte. La copie ne mélange donc jamais deux versions du GTFS.
- Même date des données : seuls les fichiers manquants sont ajoutés, ceux des favoris retirés sont supprimés. Un changement de favoris relance la synchronisation.
- Synchronisation déclenchée au démarrage en ligne, au retour du réseau (`online`), quand la page redevient visible et à chaque changement de favoris.
- Limite connue : en ligne, si un fichier dépasse le délai de 4 s et vient de la copie alors que les autres viennent du réseau, la page peut combiner deux dates des données. Cela n'arrive que dans la fenêtre entre un déploiement et la synchronisation suivante, sur un réseau très lent.

### Tailles mesurées

Build local du 8 décembre 2026 (`origin/20-favoris`, 1 116 zones d'arrêt, 112 lignes). Le cache du navigateur stocke les corps décompressés : ce sont les tailles brutes qui comptent.

| Élément | Brut | Gzip |
|---|---|---|
| Shell (HTML, JS, CSS, 2 polices) | 433 Ko | environ 230 Ko |
| `search-index.json` | 118 Ko | 21 Ko |
| `service-dates.json` | 31 Ko | 2 Ko |
| Départs d'une zone d'arrêt | médiane 8 Ko, 90e centile 32 Ko, max 178 Ko (Saint-Tarts) | max 36 Ko |
| Ligne | médiane 6 Ko, 90e centile 52 Ko, max 103 Ko (ligne 90) | max 12 Ko |
| Toutes les zones d'arrêt | 15,8 Mo | 3,2 Mo |

Copie typique (5 favoris) : environ 300 Ko. Cas extrême (10 zones d'arrêt parmi les plus lourdes, 5 grosses lignes) : environ 2,4 Mo. Avec le shell, moins de 3 Mo, loin des quotas de Chrome, Firefox et Safari.

### Quota et éviction

- Pas de plafond sur le nombre de favoris. Une écriture refusée (quota dépassé) arrête la synchronisation et garde la copie précédente.
- En mode installé (`display-mode: standalone`), l'app demande un stockage persistant (`navigator.storage.persist()`). Pas dans un onglet : Firefox ouvrirait une demande d'autorisation.
- iOS : l'app ajoutée à l'écran d'accueil a son propre compteur d'usage, la règle de Safari qui efface le stockage après 7 jours sans visite ne s'y applique pas. Dans un onglet Safari, cette règle efface la copie comme les favoris : comportement existant, non traité ici.

### État hors ligne

- L'app passe hors ligne sur l'événement `offline` ou sur une réponse venue de la copie. Elle en sort sur l'événement `online` suivi d'une réponse réseau réussie.
- Un bandeau unique, sous l'en-tête, sur tous les écrans : « Hors ligne. Horaires théoriques du 8 décembre 2026, valables jusqu'au 29 août 2027. » La date des données et la période de validité sont celles de la copie, lues dans son `meta.json`.
- Copie de plus de 7 jours : le bandeau ajoute « Ils ont peut-être changé depuis. »
- Après la fin de la période de validité : « Hors ligne. Les horaires enregistrés ont expiré le 29 août 2027. Connectez-vous pour les mettre à jour. » Les écrans affichent leur état vide habituel.
- Zone d'arrêt ou ligne absente de la copie : l'état « Connexion indisponible » de #25, complété par « Ajoutez cet arrêt à vos favoris pour le consulter hors ligne. » sur la page arrêt.
- Temps réel : le sondage s'arrête tant que l'app est hors ligne et reprend au retour du réseau. Les départs restent en horaire théorique, sans message d'erreur temps réel en plus du bandeau.
- Le pied de page de #28 continue d'afficher la date des données embarquée dans le shell.

### Mise à jour de l'app

- Le service worker d'un nouveau déploiement s'installe en arrière-plan et attend. Aucune invite « Nouvelle version disponible » : le déploiement est quotidien, l'invite le serait aussi.
- Il s'active quand la page passe en arrière-plan (`visibilitychange` vers caché) ou au lancement suivant. La page se recharge alors, invisible pour l'usager. Jamais de rechargement d'une page visible.
- Un module chargé à la demande introuvable (ancienne version encore ouverte) recharge la page une seule fois.
- À l'activation, les caches de shell des versions précédentes sont supprimés. La copie hors ligne n'est pas touchée : la page la resynchronise.

### Vercel

- `vercel.json` : en-tête `Cache-Control: no-cache` sur `/sw.js`. La règle de réécriture SPA exclut déjà les chemins à extension, donc `/sw.js` n'est pas réécrit vers `index.html`.
- Le service worker sert lui-même `index.html` aux navigations hors ligne : la réécriture de Vercel n'intervient qu'en ligne.

## Décisions de test

- Un bon test vérifie le comportement observable : la stratégie choisie pour une URL, les fichiers présents dans la copie après une synchronisation, le texte du bandeau. Pas les appels internes.
- Routage : la fonction pure de choix de stratégie, table de cas (navigation, `/assets`, `/data`, `/api`, chemins à extension, autre origine).
- Copie hors ligne : liste des fichiers à partir des favoris (fonction pure), puis synchronisation avec un Cache Storage et un `fetch` simulés : nouvelle date des données, favori ajouté ou retiré, échec en cours de route, quota dépassé.
- Réseau d'abord avec délai : le gestionnaire `/data` avec `fetch` et horloge simulés.
- Bandeau et état hors ligne : tests de composant, à la manière de `States.test.tsx` (#25) et `SiteFooter.test.tsx` (#28).
- Pas de test de bout en bout automatisé. La PR décrit une vérification manuelle : DevTools hors ligne, réseau lent, mise à jour après redéploiement, iPhone en mode installé.
- Lighthouse CI et le budget de JS initial (#27) doivent rester verts.

## Hors périmètre

- Bouton ou invite d'installation dans l'app : Chrome propose déjà l'installation, iOS passe par le menu Partager.
- Mise en cache des zones d'arrêt et lignes non favorites, y compris celles récemment consultées.
- Temps réel hors ligne, notifications, synchronisation en arrière-plan.
- Protection contre l'effacement du stockage dans un onglet Safari.

## Notes

- Dépend des branches non fusionnées de #20 (favoris), #25 (états), #27 (budgets) et #28 (manifeste et `meta.json`).
- Question ouverte : faut-il garder les zones d'arrêt récemment consultées dans la copie ? Recommandation : non pour l'instant. La règle « favori = disponible hors ligne » reste simple à expliquer.

## Décisions du grill

1. Périmètre hors ligne : favoris seulement, plus l'index de recherche, les dates de service et `meta.json`.
2. Données en ligne : réseau d'abord avec délai de 4 s et repli sur la copie. Stale-while-revalidate écarté.
3. Temps réel : jamais mis en cache par le service worker, sondage suspendu hors ligne.
4. Outil : service worker écrit à la main, sans Workbox ni vite-plugin-pwa (ADR 00XX).
5. Mise à jour : silencieuse, activation quand l'app passe en arrière-plan ou au lancement suivant.
6. Installation : pas de bouton dans l'app.
7. Remplissage de la copie : par la page, qui connaît les favoris, en tâche de fond.
8. Cohérence : une copie par date des données, remplacée d'un bloc.
9. Fichiers de ligne : seulement ceux des favoris par sens.
10. Indicateur : bandeau unique avec la date des données et la fin de validité de la copie.
11. Arrêt absent de la copie : état #25 et invitation à l'ajouter aux favoris.
12. Copie ancienne : mention après 7 jours, message d'expiration après la période de validité.
13. Quota : pas de plafond, stockage persistant demandé en mode installé seulement.
14. Vercel : `no-cache` sur `/sw.js`, navigations hors ligne servies par le service worker.
15. Développement : pas de service worker avec `pnpm dev`.
16. Budgets : enregistrement après `load`, code initial sous 1 Ko.
