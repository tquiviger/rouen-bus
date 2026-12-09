import { lineDetailsFile, type Trip } from "@rouen-bus/core";
import type { Network } from "./build-data.ts";
import type { DataFile } from "./data-files.ts";
import { countingUntimed } from "./departure-files.ts";
import { buildLineDetails } from "./line-details.ts";
import { buildLines } from "./lines.ts";
import { readTable } from "./read-table.ts";

/** Environ deux fois le Métro, plus gros fichier : 12 Ko en gzip au 8 décembre 2026. */
const LINE_DETAILS_MAX_COMPRESSED_BYTES = 25_000;

/** Un fichier par ligne du réseau, sous lines/<Line.id>.json. */
export async function lineFiles({ gtfsDir, routes, stopAreas }: Network): Promise<DataFile[]> {
  const trips: Trip[] = [];
  for await (const trip of readTable(gtfsDir, "trips")) trips.push(trip);
  const counter = { untimed: 0 };
  const details = await buildLineDetails({
    lines: buildLines(routes),
    stopAreas,
    trips,
    stopTimes: countingUntimed(readTable(gtfsDir, "stop_times"), counter),
  });
  // Avertissement seulement : le GTFS autorise des heures vides hors points de référence.
  if (counter.untimed > 0) {
    console.warn(
      `${counter.untimed} horaire(s) sans heure dans stop_times.txt : absents des fichiers de lignes`,
    );
  }
  return details.map((content) => ({
    path: lineDetailsFile(content.line.id),
    content,
    maxCompressedBytes: LINE_DETAILS_MAX_COMPRESSED_BYTES,
  }));
}
