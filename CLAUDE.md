# rouen-bus

Web app des horaires du réseau Astuce (Métropole Rouen Normandie) : recherche de lignes et d'arrêts, grilles horaires, prochains passages en temps réel. Projet personnel : les guidelines Leopia sur la stack et l'hébergement ne s'appliquent pas, les conventions de workflow si.

## Langue

- Tout en français : issues, PR, messages de commit, documentation, ADR, commentaires, textes de l'interface.
- Les identifiants du code (variables, fonctions, fichiers) restent en anglais.
- Commits au format Conventional Commits : préfixe en anglais (`feat`, `fix`, `chore`...), description en français.

## Suivi du travail

- Board : https://github.com/users/tquiviger/projects/2
- Les epics sont des labels `epic: ...`, jamais des issues parentes. Chaque issue porte exactement un label d'epic.
- Milestones : `MVP` et `Plus tard`. Champs du board à renseigner : Status, Priority (P0 à P2), Size (XS à XL).
- Une branche par issue (`gh issue develop <n>`), `Closes #<n>` dans la PR.

## Stack

TypeScript partout, monorepo pnpm, React + Vite, Node 26, Vercel (fonctions en région cdg1). Le détail et les justifications sont dans `docs/adr/`. Le vocabulaire du domaine est dans `GLOSSARY.md`.

## Commandes

Après chaque changement, lancer :

```sh
pnpm lint        # Biome : lint et formatage
pnpm typecheck   # tsc sur tous les packages
pnpm test        # Vitest sur tous les packages
```

`pnpm data:fetch` puis `pnpm data:build` génèrent les JSON du front dans `apps/web/public/data/` (ignoré par Git). Les générateurs sont listés dans `packages/pipeline/src/build-data.ts`, les formats des fichiers sont typés dans `packages/core`. Un générateur qui a besoin d'une autre table la lit depuis `network.gtfsDir` ; `stop_times` se lit au fil de l'eau avec `readTable`, jamais en tableau. Fichiers produits : `search-index.json`, `service-dates.json`, `departures/<zone d'arrêt>.json`, `lines/<ligne>.json` (arrêts ordonnés, grille horaire décodée par `tripPassages` et tracé de chaque sens, position des zones d'arrêt). Le tracé vient de `shapes.txt` (`loadShapes`) : les shapes TCAR et TNI n'ont qu'un point par quai, leur tracé relie donc les arrêts en ligne droite. Ce n'est pas un bug à corriger dans le pipeline.

`pnpm format` corrige le formatage. Biome ignore les fichiers Markdown.

Budget de performance (#27) : `pnpm perf` après un build avec données (JS initial < 150 Ko gzip par page, Lighthouse mobile ≥ 95). Une nouvelle page chargée par `lazy` s'ajoute à `PAGES` dans `apps/web/scripts/check-initial-js.ts`, un module chargé après une action de l'usager à `ON_DEMAND`. Un module `ON_DEMAND` qui réutilise du code d'une page (la carte et `stop/livePolling.ts`) partage son chunk : le nom de ce chunk va dans `SHARED_WITH_PAGES`, sinon `perf:js` y voit une fuite de la carte.

En production, Vercel lance `pnpm build:prod` (téléchargement du GTFS, `data:build`, build du front) ; la CI lance `pnpm build`, et seul le workflow `lighthouse.yml` (push sur `main`, PR avec le label `lighthouse`) télécharge le GTFS, mis en cache pour la journée. Le workflow `.github/workflows/daily-refresh.yml` redéploie chaque jour vers 5 h (Paris) par le deploy hook et échoue si le build Vercel échoue.

## Conventions de code

- Les packages internes exposent leurs sources TypeScript directement (`exports` vers `src/index.ts`), sans étape de build.
- Les imports relatifs portent l'extension `.ts` ou `.tsx`.
- Les zones d'arrêt viennent de `loadStopAreas` (packages/pipeline), jamais directement de `stops.txt` : le GTFS duplique chaque lieu par exploitant.
- Un horaire GTFS ne s'additionne jamais à minuit : passer par `serviceTimeToInstant` et `ServiceCalendar` (`packages/core`), qui gèrent la journée de service et les changements d'heure.
- La lecture des flux GTFS-RT vit dans `packages/realtime`, pas dans `packages/core` : core reste sans entrée-sortie ni dépendance protobuf.
- Un nouveau flux GTFS-RT (VehiclePositions...) passe par `createFeedReader` (cache, délai, échec, lectures partagées) avec ses URL par exploitant et son décodeur, pas par une copie de `createRealtimeReader`.
- Les fonctions `api/stops/[stopAreaId]/realtime.ts` et `api/lines/[lineId]/vehicles.ts` (Vercel Functions) restent des coquilles : la logique est dans `createStopRealtimeHandler` et `createLineVehiclesHandler` (`packages/realtime`), le contrat de réponse dans `packages/core` (`StopRealtime`, `LineVehicles`).
- Dans `api/`, importer les packages par chemin relatif (`../../../packages/realtime/src/index.ts`), jamais par `@rouen-bus/*` : Vercel compile les sources en .js mais garde l'`exports` vers `src/index.ts`, introuvable une fois déployé. Vérifier avec `pnpm dlx vercel@latest build` (sans déployer). La règle vaut aussi pour les valeurs que `packages/realtime` importe de `packages/core` (`../../core/src/realtime-status.ts`) ; les `import type` sont effacés et restent en `@rouen-bus/core`.
- En développement, un plugin de `apps/web/vite.config.ts` sert les mêmes routes avec ces handlers ; une nouvelle fonction `api/` s'y ajoute. `vite preview` n'a pas d'API : la page arrêt reste en horaires théoriques.
- Les fonctions ne lisent pas le GTFS : elles chargent depuis `process.cwd()` des fichiers produits par `pnpm data:build` et embarqués par `includeFiles` dans `vercel.json` (clé en glob : les crochets du nom de fichier y seraient une classe de caractères). Temps réel des zones d'arrêt : `stop-platforms.json`, 503 sans lui. Véhicules : `line-routes.json`, 503 sans lui, et `stop-platforms.json` pour la zone d'arrêt courante (`current_stop` à null sans lui, jamais de 503). Renommer un de ces fichiers ou une fonction oblige à mettre à jour `vercel.json`.

## Design system

- Direction visuelle et règles : `docs/design/direction-visuelle.md`.
- Tokens dans `apps/web/src/design/tokens.css`, une valeur `light-dark(clair, sombre)` par couleur. Ne pas écrire de couleur en dur dans un composant : ajouter un token `--color-*`. `tokens.test.ts` vérifie chacun à 4,5:1 sur le fond dans les deux thèmes, sauf ceux de `NON_TEXT_TOKENS` (fond, filets, survol) : y inscrire tout nouveau token qui ne porte pas de texte.
- Styles en CSS Modules, sans framework CSS ni kit d'interface.
- Une pastille de ligne passe toujours par `LineBadge` ou `badgeColors()`, jamais par `route_color` brut : la correction de contraste y est appliquée.
- Routeur maison, sans bibliothèque : les routes et leurs URL sont dans `apps/web/src/router/routes.ts` (type `Route`, `parseRoute`, `routePath`), l'aiguillage vers les pages dans `apps/web/src/App.tsx`. Un lien interne passe par `Link` (`router/Router.tsx`), jamais par un `<a href>` écrit à la main. Les identifiants d'URL sont les `urlId` des données générées (`tcar-91`), pas les `route_id` ou `stop_id` bruts. Le repli SPA de `vercel.json` exclut `/api`, `/data`, `/assets` et tout chemin avec une extension : une nouvelle URL client ne doit pas en avoir (`spaFallback.test.ts` le vérifie).
- Les composants de `apps/web/src/components/` sont présentationnels : pas de chargement de données. Vitrine : `/design.html` avec `pnpm dev`.
- Départs et temps réel de zones d'arrêt : toujours par `useStopAreaFeeds` (`apps/web/src/stop/stopAreaFeeds.ts`), qui sert la page arrêt et les favoris pour n'importe quelle liste de zones (un sondage par zone, en pause onglet caché). Ne pas réécrire un sondage ou un battement à part. Carte d'une zone avec ses prochains passages : `stop/StopAreaCard.tsx`.
- États partagés (issue #25) : squelettes dans `components/Skeleton.tsx`, erreur et vide dans `components/States.tsx`, introuvable dans `pages/NotFoundPage.tsx`. Un échec de chargement garde sa cause (`loadFailure`, `components/loadFailure.ts`) : connexion ou service.
- Accessibilité (issue #26) : un contenu rafraîchi périodiquement (passages, attentes) n'est jamais dans une zone live (`role="status"`, `alert`) ; seuls les changements d'état sont annoncés. Une zone live dont le texte change en place reste rendue en permanence (légende du temps réel, `FavouritesList`, `DirectionBox`) ; celles de `Skeleton` et `ErrorState` n'existent que si `announce` est vrai et s'annoncent à leur apparition. Les liens de saut passent par `SkipLink` (`components/`), seule exception à la règle de `Link` : ancre `#id` vers une cible en `tabIndex={-1}`, sans changement d'URL. Le titre de l'onglet précis d'un écran passe par `useDocumentTitle`, jamais par `document.title`. Toute animation se coupe sous `prefers-reduced-motion` (tokens `--duration-*` à 0, ou règle dédiée). La CI exige un score accessibilité Lighthouse d'au moins 95 (`apps/web/lighthouserc.json`), sur `main` et sur les PR qui portent le label `lighthouse`.

## Service worker

- Écrit à la main (ADR 0007), sans Workbox. Logique en fonctions pures dans `apps/web/src/sw/` ; `sw.ts` ne fait que brancher les événements et n'est vérifié que par `tsconfig.sw.json` (types WebWorker, exclu du tsconfig principal).
- `build-time/serviceWorkerPlugin.ts` le compile en `/sw.js` après le build, avec la liste du précache lue dans `dist/.vite/manifest.json` : ne pas retirer `build.manifest`.
- `/api` n'est jamais intercepté. Le service worker ne met jamais `/data` en cache lui-même. Une réponse servie depuis la copie porte l'en-tête `X-Offline-Copy`.
- Le précache exclut les fichiers du build dont le chemin correspond à `EXCLUDED_BUILT` (`build-time/precache.ts`, MapLibre par défaut) : une nouvelle dépendance lourde chargée à la demande s'y ajoute.
- Les caches du shell portent le préfixe `rouen-bus-shell-` et sont les seuls supprimés à l'activation : la copie hors ligne doit en utiliser un autre.
- Mise à jour silencieuse (#91, `src/sw/silentUpdate.ts`) : jamais de `skipWaiting` à l'installation ni de rechargement d'une page visible. La page envoie `SKIP_WAITING` (`src/sw/messages.ts`, seul module partagé avec `sw.ts`) au service worker en attente quand elle passe en arrière-plan, puis se recharge au `controllerchange`. Marqueur de déploiement : `generatedAt` embarqué (`__DATA_META__`) comparé à `/data/meta.json` du réseau, différent à chaque `build:prod`.
- Un import à la demande en échec (`vite:preloadError`) recharge la page une fois par build et par session (`src/sw/missingModule.ts`, garde en `sessionStorage`). Un `lazy` doit passer par `import()` pour en profiter.
- Copie hors ligne : remplie par la page (`apps/web/src/offline/`), dans un cache `rouen-bus-offline-copy-<generatedAt>` par date des données. Le service worker ne sert que la copie nommée par le pointeur `/__active` du cache `rouen-bus-offline-pointer`, écrit en dernier par la synchronisation (`meta.json` en dernier dans la copie, puis le pointeur, puis suppression des autres copies). Synchronisation sous le verrou Web Locks `rouen-bus-offline-sync`. N'y écrire qu'une réponse du réseau, jamais une réponse portant `X-Offline-Copy`.
- État hors ligne : `connectivity` (`offline/connectivity.ts`). Un chargeur de `/data` passe par `fetchDataFile`, sinon une réponse de la copie ne fait pas passer l'app hors ligne. `createRealtimePoller` se suspend seul hors ligne : ne pas ajouter de garde dans les pages. Le bandeau (`OfflineBanner`) lit les dates dans le `meta.json` de la copie, pas dans `__DATA_META__`.
- `offlineCopySync.ts` est chargé à la demande après `load` sur toutes les pages : il figure dans `AFTER_LOAD` de `scripts/check-initial-js.ts`, pas dans `PAGES`.

## Recherche

- Algorithme maison dans `apps/web/src/search/networkSearch.ts`, règles et classement décrits dans l'issue #19. Le régler par les tests de `networkSearch.test.ts`, pas à l'œil.
- Ces tests lisent `searchIndex.fixture.json`, un extrait de l'index réel commité (le vrai index est ignoré par Git et absent de la CI). À régénérer si le format de `SearchIndex` change.

## Page ligne

- Présentation du parcours dans `apps/web/src/line/lineStops.ts` (mentions de branche, schéma de ligne), règles dans l'issue #21.
- Onglet Carte (#77) dans `apps/web/src/map/`. Seul `LineMap.tsx` importe `maplibre-gl` en valeur, et seul `LineMapPanel` l'importe, dynamiquement : partout ailleurs, `import type`. Un nouveau calque passe par un `MapOverlay`, pas par un autre composant de carte ; sa bulle éventuelle par `MapOverlay.popup` (zone de toucher de 44 px, contenu React rendu par portail). Une seule bulle pour toute la carte : dans la zone de toucher, le calque de plus haute `priority` l'emporte (véhicules avant zones d'arrêt, #83) ; `locate` la fait suivre un élément qui bouge, et un `content` devenu null la ferme. Le tracé, les zones d'arrêt et les véhicules (#81) sont construits dans `LineMap`, qui interroge lui-même l'API des véhicules (`map/vehiclePolling.ts`) : ce code reste dans le chunk de la carte. Le résumé des véhicules (`VehicleSummary`, #82) remonte à `LineMapPanel` par `onVehicleSummary` : seul son `status`, qui ne change qu'avec l'état ou le nombre de véhicules, est dans la zone live permanente ; son `age` vieillit à chaque battement et reste hors de la zone, pour ne pas être annoncé toutes les 30 s. Une icône de calque `symbol` passe par `MapOverlay.images`. Un module en valeur importé à la fois par `LineMap` et par le graphe statique de la page ligne (`colorScheme.ts`, `mapStyle.ts`...) fait importer au chunk de la carte celui de la page, et `pnpm perf:js` échoue : la page passe des données, la carte en tire les calques.
- La même carte s'ouvre sous un sens de la page arrêt (spec `docs/specs/126-carte-vehicules-arret.md`) : `map/StopMapPanel.tsx` charge le fichier de la ligne et rend `LineMapPanel` avec une mise au point (`MapFocus`, `map/mapFocus.ts`), que `LineMap` et `vehicleDisplay` reçoivent en option ; sans elle, rien ne change sur la page ligne. `StopBoardView` reçoit la carte par `directionMap`, l'état ouvert vit dans `StopPage` (un seul sens à la fois). `LineMapPanel` est dans le graphe statique des deux pages : la règle des imports ci-dessus vaut aussi pour la page arrêt. L'attente des passages passe en données (`mapDepartures`, la fonction de `DirectionTimes`) : la carte ne la recalcule jamais. La jointure passage-véhicule est faite une seule fois, dans `vehicleDisplay` (`followed`) : par trajet, à chaque passage listé de ce trajet non supprimé et prévu à moins de 12 h (`SAME_SERVICE_DAY_MS`, le flux ne date pas les trajets), le premier portant l'étiquette (`labelled`) : l'étiquette, le cadrage (`focusFrame`) et les phrases sous la carte (`VehicleSummary.followed`, hors zone live comme `age`) la lisent. Les noms des zones d'arrêt courantes arrivent en données (`MapFocus.stopAreaNames`, tirés de l'index de recherche par `StopPage`) : la carte n'importe pas l'index. `keepUnchangedVehicles` garde le même résumé tant que ses textes ne changent pas : `LineMap` le remonte sur ce seul critère. `current_stop` peut manquer dans une réponse en cache d'avant #128.
- Ses tests lisent `metro.fixture.json` et `f8.fixture.json`, extraits réels des fichiers de ligne (un trajet sur dix par variante). À régénérer si le format de `LineDetails` change.

## Arrêts à proximité

- Spec : `docs/specs/32-arrets-a-proximite.md`. Code dans `apps/web/src/nearby/`, écran `pages/NearbyPage.tsx`.
- La position de l'usager ne quitte pas la mémoire : jamais dans le stockage local, l'URL, un journal ni une requête. Elle vit dans le `Locator` de l'écran, le temps de la session.
- Aucune demande de position sans clic, sauf autorisation déjà accordée (`createLocator`, navigateur injecté dans les tests).
- Distance à vol d'oiseau : `distanceMeters` de `packages/core`, partagée avec le regroupement des zones d'arrêt du pipeline. Les positions viennent de l'index de recherche (`lat`, `lon` à 5 décimales).
- L'accueil n'importe que `nearby/geolocationSupport.ts` : tout le reste doit rester dans le chunk de l'écran.
