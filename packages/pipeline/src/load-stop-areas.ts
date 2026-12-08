import { readFile } from "node:fs/promises";
import type { Stop, StopArea, Trip } from "@rouen-bus/core";
import { type CommuneBoundaries, createCommuneLocator } from "./communes.ts";
import { COMMUNES_FILE, GTFS_DIR } from "./paths.ts";
import { readTable } from "./read-table.ts";
import { buildStopAreas } from "./stop-areas.ts";

/** Point d'entrée des générateurs. Sans appel réseau : le GTFS doit déjà être en cache. */
export async function loadStopAreas(
  gtfsDir: string = GTFS_DIR,
  communesFile: string = COMMUNES_FILE,
): Promise<StopArea[]> {
  const boundaries = JSON.parse(await readFile(communesFile, "utf8")) as CommuneBoundaries;
  const stops: Stop[] = [];
  for await (const stop of readTable(gtfsDir, "stops")) stops.push(stop);
  const trips: Pick<Trip, "tripId" | "routeId">[] = [];
  for await (const { tripId, routeId } of readTable(gtfsDir, "trips")) {
    trips.push({ tripId, routeId });
  }
  return buildStopAreas({
    stops,
    trips,
    // Lu au fil de l'eau : les 600 000 horaires ne sont jamais tous en mémoire.
    stopTimes: readTable(gtfsDir, "stop_times"),
    communeAt: createCommuneLocator(boundaries),
  });
}
