// Point d'entrée du service worker, compilé à part en /sw.js par build-time/serviceWorkerPlugin.ts.
// Vérifié par tsconfig.sw.json (types WebWorker) ; la logique testée est dans les modules voisins.
import { matchOfflineCopy } from "../offline/copyCaches.ts";
import { networkFirst } from "./networkFirst.ts";
import { chooseStrategy } from "./routing.ts";
import {
  cacheFirst,
  precacheShell,
  type ShellConfig,
  serveShell,
  staleShellCaches,
} from "./shell.ts";

declare const self: ServiceWorkerGlobalScope;
declare const __SW_SHELL__: ShellConfig;

const shell = __SW_SHELL__;
const precached = new Set(shell.urls);

// Pas de skipWaiting : une nouvelle version attend que l'app soit fermée (activation en
// arrière-plan : #91).
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(shell.cacheName).then((cache) => precacheShell(cache, shell, self.location.origin)),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const stale = staleShellCaches(await caches.keys(), shell.cacheName);
      await Promise.all(stale.map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const strategy = chooseStrategy(request, self.location.origin, precached);
  if (strategy === "pass") return;
  const fetch = (r: Request) => self.fetch(r);
  if (strategy === "network-first") {
    event.respondWith(
      networkFirst(request, { fetch, matchCopy: (r) => matchOfflineCopy(caches, r) }),
    );
    return;
  }
  event.respondWith(
    caches
      .open(shell.cacheName)
      .then((cache) =>
        strategy === "shell"
          ? serveShell(request, cache, fetch)
          : cacheFirst(request, cache, fetch),
      ),
  );
});
