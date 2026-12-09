import type { Route } from "../router/routes.ts";

const appName = "Rouen Bus";

const pageNames: Record<Exclude<Route["name"], "home">, string> = {
  search: "Recherche",
  nearby: "Arrêts à proximité",
  line: "Ligne",
  stop: "Arrêt",
  notFound: "Introuvable",
};

/**
 * Titre de l'onglet pour un écran. `name` (nom court de la ligne, nom de l'arrêt) n'arrive
 * qu'avec les données : sans lui, le titre reste générique.
 */
export function documentTitle(route: Route, name?: string): string {
  if (route.name === "home") return appName;
  if (name !== undefined && route.name === "line") return `Ligne ${name} · ${appName}`;
  if (name !== undefined && route.name === "stop") return `${name} · Arrêt · ${appName}`;
  return `${pageNames[route.name]} · ${appName}`;
}

/** Titre qu'un écran a signalé à AppShell, rattaché à l'URL affichée à ce moment-là. */
export type ReportedTitle = { route: Route; title: string };

/**
 * Titre à afficher. Un titre signalé pour une autre URL (autre objet Route) est périmé : l'ordre
 * des effets d'AppShell et de l'écran n'a donc pas d'importance.
 */
export function shownTitle(route: Route, reported: ReportedTitle | null): string {
  return reported?.route === route ? reported.title : documentTitle(route);
}

/**
 * Page introuvable affichée, y compris pour une ligne ou un arrêt inconnus sous une URL valide :
 * exclusion de l'indexation. Le repli SPA répond 200, les robots ne voient que cette balise.
 * Renvoie de quoi retirer la balise.
 */
export function markNotFound(doc: Document): () => void {
  const robots = doc.createElement("meta");
  robots.name = "robots";
  robots.content = "noindex";
  doc.head.append(robots);
  return () => robots.remove();
}
