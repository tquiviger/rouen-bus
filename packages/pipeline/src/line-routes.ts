import type { LineRoutesMap, Route } from "@rouen-bus/core";
import { buildLines } from "./lines.ts";

/** Même identifiant de ligne que les fichiers `lines/<ligne>.json` et les URL du front. */
export function buildLineRoutes(routes: readonly Route[]): LineRoutesMap {
  const agencies = new Map(routes.map((route) => [route.routeId, route.agencyId]));
  return Object.fromEntries(
    [...buildLines(routes)].map(([routeId, line]) => {
      const operator = agencies.get(routeId);
      // Sans exploitant, la fonction des véhicules dirait la ligne non couverte, pendant 1 h.
      if (!operator) throw new Error(`Ligne ${routeId} sans agency_id dans routes.txt`);
      return [line.id, { operator, routeIds: [routeId] }];
    }),
  );
}
