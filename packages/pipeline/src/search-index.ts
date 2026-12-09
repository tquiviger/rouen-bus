import type { Route, SearchIndex, StopArea } from "@rouen-bus/core";
import { buildLines } from "./lines.ts";

export interface SearchIndexSources {
  routes: readonly Route[];
  stopAreas: readonly StopArea[];
}

/** Index des lignes et des zones d'arrêt, réduit à ce dont la recherche a besoin. */
export function buildSearchIndex({ routes, stopAreas }: SearchIndexSources): SearchIndex {
  const servedRouteIds = new Set(stopAreas.flatMap((area) => area.routeIds));
  // Identifiants attribués sur toutes les lignes avant le filtre : ils ne dépendent pas de celles qui circulent.
  const lines = new Map([...buildLines(routes)].filter(([routeId]) => servedRouteIds.has(routeId)));
  const position = new Map([...lines.keys()].map((routeId, index) => [routeId, index]));
  const positionOf = (routeId: string): number => {
    const index = position.get(routeId);
    if (index === undefined) throw new Error(`Ligne absente de routes.txt : « ${routeId} »`);
    return index;
  };
  return {
    lines: [...lines.values()],
    stopAreas: stopAreas
      .filter((area) => area.routeIds.length > 0)
      .map((area) => ({
        id: area.id,
        name: area.name,
        commune: area.commune?.name ?? null,
        lines: area.routeIds.map(positionOf).sort((a, b) => a - b),
        lat: roundCoordinate(area.lat),
        lon: roundCoordinate(area.lon),
      })),
  };
}

/** 5 décimales : environ 1 m, assez pour une distance à pied, sans alourdir l'index. */
function roundCoordinate(degrees: number): number {
  return Math.round(degrees * 1e5) / 1e5;
}
