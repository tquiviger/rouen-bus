import type { Route } from "../router/routes.ts";

const appName = "Rouen Bus";

const pageNames: Record<Exclude<Route["name"], "home">, string> = {
  search: "Recherche",
  line: "Ligne",
  stop: "Arrêt",
  notFound: "Page introuvable",
};

/** Titre de l'onglet pour un écran. */
export function documentTitle(route: Route): string {
  return route.name === "home" ? appName : `${pageNames[route.name]} · ${appName}`;
}
