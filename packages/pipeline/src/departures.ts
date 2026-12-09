import type {
  Departure,
  DepartureGroup,
  Line,
  StopArea,
  StopDepartures,
  StopTime,
  Trip,
} from "@rouen-bus/core";

export interface StopDeparturesSources {
  /** Lignes indexées par route_id, dans l'ordre du réseau (buildLines). */
  lines: ReadonlyMap<string, Line>;
  stopAreas: readonly StopArea[];
  trips: readonly Trip[];
  stopTimes: Iterable<StopTime> | AsyncIterable<StopTime>;
}

/** Départ en attente : on ne sait qu'à la fin de la lecture s'il est le dernier arrêt du trajet. */
interface Candidate {
  time: number;
  trip: Trip;
  stopSequence: number;
}

interface PendingGroup {
  key: Omit<DepartureGroup, "departures">;
  /** Rang de la ligne dans l'ordre du réseau. */
  lineRank: number;
  candidates: Candidate[];
}

/**
 * Départs théoriques de chaque zone d'arrêt, dans l'ordre de stopAreas : une zone sans départ
 * reçoit des groupes vides. Un passage sans heure est ignoré. Un passage où la montée est
 * interdite, dont le dernier arrêt du trajet, n'est pas un départ.
 */
export async function buildStopDepartures({
  lines,
  stopAreas,
  trips,
  stopTimes,
}: StopDeparturesSources): Promise<StopDepartures[]> {
  const tripById = new Map(trips.map((trip) => [trip.tripId, trip]));
  const areaOfStop = new Map(
    stopAreas.flatMap((area) => area.platformIds.map((stopId) => [stopId, area.id] as const)),
  );
  const lineRank = new Map([...lines.keys()].map((routeId, rank) => [routeId, rank]));

  const lastSequence = new Map<string, number>();
  const groupsByArea = new Map<string, Map<string, PendingGroup>>();
  for await (const stopTime of stopTimes) {
    const trip = tripById.get(stopTime.tripId);
    if (!trip) continue;
    lastSequence.set(
      trip.tripId,
      Math.max(lastSequence.get(trip.tripId) ?? stopTime.stopSequence, stopTime.stopSequence),
    );
    const time = stopTime.departureTime ?? stopTime.arrivalTime;
    const areaId = areaOfStop.get(stopTime.stopId);
    const line = lines.get(trip.routeId);
    if (stopTime.pickupType === 1 || time === null || !areaId || !line) continue;

    const groups = groupsByArea.get(areaId) ?? new Map<string, PendingGroup>();
    groupsByArea.set(areaId, groups);
    const id = JSON.stringify([trip.routeId, trip.directionId, trip.headsign, stopTime.stopId]);
    let group = groups.get(id);
    if (!group) {
      group = {
        key: {
          line: line.id,
          direction: trip.directionId,
          headsign: trip.headsign,
          stopId: stopTime.stopId,
        },
        lineRank: lineRank.get(trip.routeId) ?? lineRank.size,
        candidates: [],
      };
      groups.set(id, group);
    }
    group.candidates.push({ time, trip, stopSequence: stopTime.stopSequence });
  }

  return stopAreas.map((area) => {
    const pending = [...(groupsByArea.get(area.id)?.values() ?? [])]
      .map((group) => ({
        ...group,
        candidates: group.candidates.filter(
          (candidate) => candidate.stopSequence !== lastSequence.get(candidate.trip.tripId),
        ),
      }))
      .filter((group) => group.candidates.length > 0)
      .sort(
        (a, b) =>
          a.lineRank - b.lineRank ||
          directionRank(a.key.direction) - directionRank(b.key.direction) ||
          compare(a.key.headsign, b.key.headsign) ||
          compare(a.key.stopId, b.key.stopId),
      );
    const services = [
      ...new Set(pending.flatMap((group) => group.candidates.map((c) => c.trip.serviceId))),
    ].sort(compare);
    const serviceIndex = new Map(services.map((serviceId, index) => [serviceId, index]));
    const groups = pending.map(
      (group): DepartureGroup => ({
        ...group.key,
        departures: group.candidates
          .sort(
            (a, b) =>
              a.time - b.time ||
              compare(a.trip.tripId, b.trip.tripId) ||
              a.stopSequence - b.stopSequence,
          )
          .map(
            (candidate): Departure => [
              candidate.time,
              indexOf(serviceIndex, candidate.trip.serviceId),
              candidate.trip.tripId,
              candidate.stopSequence,
            ],
          ),
      }),
    );
    return { stopAreaId: area.id, services, groups };
  });
}

function indexOf(index: ReadonlyMap<string, number>, serviceId: string): number {
  const position = index.get(serviceId);
  if (position === undefined) {
    throw new Error(`Service absent de la table du fichier : « ${serviceId} »`);
  }
  return position;
}

function directionRank(direction: 0 | 1 | null): number {
  return direction ?? 2;
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
