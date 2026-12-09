import type { Route } from "../router/routes.ts";

const appName = "Rouen Bus";

const pageNames: Record<Exclude<Route["name"], "home">, string> = {
  search: "Recherche",
  line: "Ligne",
  stop: "Arrêt",
  notFound: "Introuvable",
};

/** Titre de l'onglet pour un écran. */
export function documentTitle(route: Route): string {
  return route.name === "home" ? appName : `${pageNames[route.name]} · ${appName}`;
}

/**
 * Page introuvable affichée, y compris pour une ligne ou un arrêt inconnus sous une URL valide :
 * titre dédié et exclusion de l'indexation. Le repli SPA répond 200, les robots ne voient que
 * cette balise. Renvoie de quoi retirer la balise.
 */
export function markNotFound(doc: Document): () => void {
  doc.title = documentTitle({ name: "notFound" });
  const robots = doc.createElement("meta");
  robots.name = "robots";
  robots.content = "noindex";
  doc.head.append(robots);
  return () => robots.remove();
}
