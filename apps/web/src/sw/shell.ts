/** Les caches de la copie hors ligne (#89) ont un autre préfixe : l'activation n'y touche pas. */
export const SHELL_CACHE_PREFIX = "rouen-bus-shell-";

export const SHELL_PAGE = "/index.html";

/** Écrit par le plugin de build `build-time/serviceWorkerPlugin.ts`. */
export type ShellConfig = { readonly cacheName: string; readonly urls: readonly string[] };

type Fetch = (request: Request) => Promise<Response>;

/** Caches de shell des versions précédentes, à supprimer à l'activation. */
export function staleShellCaches(cacheNames: readonly string[], current: string): string[] {
  return cacheNames.filter((name) => name.startsWith(SHELL_CACHE_PREFIX) && name !== current);
}

/**
 * Tout ou rien : un fichier manquant fait échouer l'installation, que le navigateur retentera.
 * `no-cache` revalide auprès du serveur : `index.html` ne vient pas d'un cache HTTP périmé.
 */
export async function precacheShell(
  cache: Pick<Cache, "addAll">,
  config: ShellConfig,
  origin: string,
): Promise<void> {
  await cache.addAll(
    config.urls.map((url) => new Request(new URL(url, origin), { cache: "no-cache" })),
  );
}

// Un serveur qui répond `Vary: Origin` (vite preview) rendrait introuvables les scripts
// `crossorigin`, demandés avec un en-tête Origin absent des requêtes du précache. Le précache
// est indexé par chemin : une requête ajoutée à l'URL ne désigne pas un autre fichier.
const SHELL_MATCH: CacheQueryOptions = { ignoreVary: true, ignoreSearch: true };

/** Le shell précaché répond à toutes les routes : le routeur de l'app choisit l'écran. */
export async function serveShell(
  request: Request,
  cache: Pick<Cache, "match">,
  fetch: Fetch,
): Promise<Response> {
  return (await cache.match(SHELL_PAGE, SHELL_MATCH)) ?? fetch(request);
}

export async function cacheFirst(
  request: Request,
  cache: Pick<Cache, "match">,
  fetch: Fetch,
): Promise<Response> {
  return (await cache.match(request, SHELL_MATCH)) ?? fetch(request);
}
