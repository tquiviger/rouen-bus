import type { StopArea, StopPlatforms } from "@rouen-bus/core";

/** Mêmes zones d'arrêt que l'index de recherche : une zone sans ligne n'a aucun passage. */
export function buildStopPlatforms(stopAreas: readonly StopArea[]): StopPlatforms {
  return Object.fromEntries(
    stopAreas.filter((area) => area.routeIds.length > 0).map((area) => [area.id, area.platformIds]),
  );
}
