/**
 * Stratégie du service worker pour une requête :
 * - `shell` : `index.html` précaché (navigation vers une route de l'app) ;
 * - `cache-first` : fichier précaché ;
 * - `network-first` : données de `/data`, copie hors ligne en repli ;
 * - `pass` : non interceptée, le navigateur la traite comme sans service worker.
 */
export type Strategy = "shell" | "cache-first" | "network-first" | "pass";

export type RoutedRequest = {
  readonly url: string;
  readonly method: string;
  readonly mode: RequestMode;
};

// Mêmes exclusions que le repli SPA de vercel.json : ces chemins ne sont jamais des routes.
const NON_ROUTE_PREFIXES = ["/api", "/data", "/assets"];

function underPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function hasExtension(pathname: string): boolean {
  return /\.[^/]*$/.test(pathname);
}

/**
 * `precached` contient les chemins du précache (`/index.html`, `/assets/...`). `/api` n'est
 * jamais intercepté : le temps réel ne passe pas par un cache.
 */
export function chooseStrategy(
  request: RoutedRequest,
  origin: string,
  precached: ReadonlySet<string>,
): Strategy {
  if (request.method !== "GET") return "pass";
  const url = new URL(request.url);
  if (url.origin !== origin) return "pass";
  const { pathname } = url;
  if (underPrefix(pathname, "/api")) return "pass";
  if (underPrefix(pathname, "/data")) return "network-first";
  if (request.mode === "navigate") {
    const isRoute =
      !NON_ROUTE_PREFIXES.some((prefix) => underPrefix(pathname, prefix)) &&
      !hasExtension(pathname);
    if (isRoute) return "shell";
  }
  if (precached.has(pathname)) return "cache-first";
  return "pass";
}
