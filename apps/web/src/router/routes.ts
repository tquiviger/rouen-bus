/**
 * Écrans de l'app. Les identifiants sont ceux des données générées (`urlId` du pipeline),
 * déjà sûrs dans une URL : `tcar-91` pour une ligne, `tcar-st-tarts` pour une zone d'arrêt.
 * Ce ne sont pas les `route_id` et `stop_id` bruts du GTFS.
 */
export type Route =
  | { name: "home" }
  | { name: "search" }
  | { name: "nearby" }
  | { name: "line"; lineId: string }
  | { name: "stop"; stopAreaId: string }
  | { name: "notFound" };

/** Écran vers lequel un lien peut pointer. */
export type LinkableRoute = Exclude<Route, { name: "notFound" }>;

const notFound: Route = { name: "notFound" };

/** Écran correspondant à un `location.pathname`. */
export function parseRoute(pathname: string): Route {
  const segments = pathname.replace(/\/$/, "").split("/").slice(1);
  const [first, id, ...rest] = segments;
  if (segments.length === 0) return { name: "home" };
  if (first === "recherche" && segments.length === 1) return { name: "search" };
  if (first === "a-proximite" && segments.length === 1) return { name: "nearby" };
  if (id === undefined || id === "" || rest.length > 0) return notFound;

  const decoded = decodeSegment(id);
  if (decoded === null) return notFound;
  if (first === "ligne") return { name: "line", lineId: decoded };
  if (first === "arret") return { name: "stop", stopAreaId: decoded };
  return notFound;
}

/** Chemin d'un écran, relu à l'identique par `parseRoute`. */
export function routePath(route: LinkableRoute): string {
  switch (route.name) {
    case "home":
      return "/";
    case "search":
      return "/recherche";
    case "nearby":
      return "/a-proximite";
    case "line":
      return `/ligne/${encodeURIComponent(route.lineId)}`;
    case "stop":
      return `/arret/${encodeURIComponent(route.stopAreaId)}`;
  }
}

function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}
