import type { Line, LineMode, Route } from "@rouen-bus/core";
import { assignIds } from "./stop-areas.ts";

/** route_type GTFS vers mode affiché. */
const MODES: ReadonlyMap<number, LineMode> = new Map([
  [0, "tram"],
  [1, "metro"],
  [3, "bus"],
  [4, "ferry"],
]);

/** Rang de famille dans l'ordre du réseau : Métro, T, F, lignes numérotées, autres. */
function family(route: Route): number {
  if (route.type === 1) return 0;
  if (/^T\d+$/.test(route.shortName)) return 1;
  if (/^F\d+$/.test(route.shortName)) return 2;
  if (/^\d+$/.test(route.shortName)) return 3;
  return 4;
}

function networkOrder(a: Route, b: Route): number {
  return (
    family(a) - family(b) ||
    a.shortName.localeCompare(b.shortName, "fr", { numeric: true }) ||
    (a.routeId < b.routeId ? -1 : a.routeId > b.routeId ? 1 : 0)
  );
}

/** Lignes du réseau indexées par route_id, insérées dans l'ordre où l'interface les présente. */
export function buildLines(routes: readonly Route[]): Map<string, Line> {
  const ids = assignIds(routes.map((route) => route.routeId));
  return new Map(
    [...routes].sort(networkOrder).map((route): [string, Line] => [
      route.routeId,
      {
        id: ids.get(route.routeId) ?? route.routeId,
        shortName: route.shortName,
        longName: route.longName,
        color: route.color,
        textColor: route.textColor,
        mode: MODES.get(route.type) ?? "other",
      },
    ]),
  );
}
