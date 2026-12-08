import { readFile } from "node:fs/promises";
import type { Stop, StopArea, StopTime, Trip } from "@rouen-bus/core";
import { type CommuneBoundaries, createCommuneLocator } from "./communes.ts";
import { COMMUNES_FILE, GTFS_DIR } from "./paths.ts";
import { readTable } from "./read-table.ts";
import { buildStopAreas } from "./stop-areas.ts";

/** Lit le GTFS décompressé et les contours communaux versionnés, puis construit les zones d'arrêt. */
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
  // Seuls les couples trajet-quai servent : on évite de garder 600 000 horaires complets.
  const stopTimes: Pick<StopTime, "tripId" | "stopId">[] = [];
  for await (const { tripId, stopId } of readTable(gtfsDir, "stop_times")) {
    stopTimes.push({ tripId, stopId });
  }
  return buildStopAreas({ stops, trips, stopTimes, communeAt: createCommuneLocator(boundaries) });
}
