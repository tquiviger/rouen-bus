import {
  buildServiceCalendar,
  type Calendar,
  type CalendarDate,
  SERVICE_DATES_FILE,
  type StopTime,
  stopDeparturesFile,
  type Trip,
} from "@rouen-bus/core";
import type { Network } from "./build-data.ts";
import type { DataFile } from "./data-files.ts";
import { buildStopDepartures } from "./departures.ts";
import { buildLines } from "./lines.ts";
import { readTable } from "./read-table.ts";
import { buildServiceDates } from "./service-dates.ts";

/** Environ deux fois le plus gros fichier du GTFS de décembre 2026 (Théâtre des Arts, 35,5 Ko). */
const STOP_DEPARTURES_MAX_COMPRESSED_BYTES = 75_000;
/** Environ cinq fois la taille de décembre 2026 (1,9 Ko) : elle croît avec la durée du flux. */
const SERVICE_DATES_MAX_COMPRESSED_BYTES = 10_000;

/** Horaires dont les deux heures sont vides, comptés au passage dans counter. */
export async function* countingUntimed(
  stopTimes: AsyncIterable<StopTime>,
  counter: { untimed: number },
): AsyncGenerator<StopTime> {
  for await (const stopTime of stopTimes) {
    if (stopTime.arrivalTime === null && stopTime.departureTime === null) counter.untimed++;
    yield stopTime;
  }
}

/**
 * Un fichier de départs par zone d'arrêt et le fichier des dates de chaque service.
 * Tous les services du GTFS sont gardés, sans horizon glissant : la sortie ne dépend pas
 * de la date du build et reste valable jusqu'à la fin du flux si un déploiement échoue.
 */
export async function departureFiles({ gtfsDir, routes, stopAreas }: Network): Promise<DataFile[]> {
  const trips: Trip[] = [];
  for await (const trip of readTable(gtfsDir, "trips")) trips.push(trip);
  const calendar: Calendar[] = [];
  for await (const row of readTable(gtfsDir, "calendar")) calendar.push(row);
  const calendarDates: CalendarDate[] = [];
  for await (const row of readTable(gtfsDir, "calendar_dates")) calendarDates.push(row);

  const counter = { untimed: 0 };
  const departures = await buildStopDepartures({
    lines: buildLines(routes),
    stopAreas,
    trips,
    // Lu au fil de l'eau, comme pour les zones d'arrêt.
    stopTimes: countingUntimed(readTable(gtfsDir, "stop_times"), counter),
  });
  // Avertissement seulement : le GTFS autorise des heures vides hors points de référence.
  if (counter.untimed > 0) {
    console.warn(
      `${counter.untimed} horaire(s) sans heure dans stop_times.txt : absents des fichiers de départs`,
    );
  }
  return [
    ...departures.map((content) => ({
      path: stopDeparturesFile(content.stopAreaId),
      content,
      maxCompressedBytes: STOP_DEPARTURES_MAX_COMPRESSED_BYTES,
    })),
    {
      path: SERVICE_DATES_FILE,
      content: buildServiceDates(
        buildServiceCalendar(calendar, calendarDates),
        trips.map((trip) => trip.serviceId),
      ),
      maxCompressedBytes: SERVICE_DATES_MAX_COMPRESSED_BYTES,
    },
  ];
}
