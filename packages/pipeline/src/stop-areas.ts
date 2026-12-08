import type { Commune, Stop, StopArea, StopTime, Trip } from "@rouen-bus/core";

export interface StopAreaSources {
  stops: readonly Stop[];
  trips: readonly Pick<Trip, "tripId" | "routeId">[];
  stopTimes: Iterable<Pick<StopTime, "tripId" | "stopId">>;
  communeAt: (lat: number, lon: number) => Commune | null;
}

/** Zone d'arrêt d'un seul exploitant, ou quai sans parent qui en tient lieu, avec ses quais. */
interface SourceStopArea {
  stop: Stop;
  platformIds: string[];
}

/** Distance sous laquelle deux zones de même nom normalisé sont le même lieu. */
const SAME_NAME_MAX_METERS = 250;
/** Distance sous laquelle deux zones sont le même lieu, quels que soient leurs noms. */
const ANY_NAME_MAX_METERS = 20;
/** Ordre de préférence des exploitants pour le nom, la position et l'identifiant d'une zone fusionnée. */
const OPERATOR_PRIORITY = ["TCAR", "TAE", "TNI"];

function urlId(stopId: string): string {
  return stopId.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

function normalizedName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Approximation équirectangulaire, précise au mètre près à l'échelle d'une agglomération. */
function distanceMeters(a: Stop, b: Stop): number {
  const radians = Math.PI / 180;
  const x = (b.lon - a.lon) * radians * Math.cos(((a.lat + b.lat) / 2) * radians);
  const y = (b.lat - a.lat) * radians;
  return 6_371_000 * Math.hypot(x, y);
}

function isSamePlace(a: Stop, b: Stop): boolean {
  const distance = distanceMeters(a, b);
  if (distance <= ANY_NAME_MAX_METERS) return true;
  return distance <= SAME_NAME_MAX_METERS && normalizedName(a.name) === normalizedName(b.name);
}

function operatorRank(stopId: string): number {
  const rank = OPERATOR_PRIORITY.indexOf(stopId.slice(0, stopId.indexOf(":")));
  return rank === -1 ? OPERATOR_PRIORITY.length : rank;
}

function byPreference(a: SourceStopArea, b: SourceStopArea): number {
  const rank = operatorRank(a.stop.stopId) - operatorRank(b.stop.stopId);
  if (rank !== 0) return rank;
  return a.stop.stopId < b.stop.stopId ? -1 : 1;
}

/** Regroupe les zones qui désignent le même lieu, de proche en proche. */
function groupSamePlaces(areas: readonly SourceStopArea[]): SourceStopArea[][] {
  const root = areas.map((_, index) => index);
  const find = (index: number): number => {
    let current = index;
    while (root[current] !== current) current = root[current] ?? current;
    root[index] = current;
    return current;
  };
  areas.forEach((a, i) => {
    for (let j = i + 1; j < areas.length; j++) {
      const b = areas[j];
      if (b && isSamePlace(a.stop, b.stop)) root[find(j)] = find(i);
    }
  });
  const groups = new Map<number, SourceStopArea[]>();
  areas.forEach((area, index) => {
    const group = groups.get(find(index)) ?? [];
    group.push(area);
    groups.set(find(index), group);
  });
  return [...groups.values()];
}

/**
 * Construit les zones d'arrêt du réseau à partir des tables GTFS.
 * Les zones dupliquées entre exploitants sont fusionnées : la zone de l'exploitant préféré
 * donne son nom, sa position et son identifiant à la zone fusionnée.
 */
export function buildStopAreas(sources: StopAreaSources): StopArea[] {
  const sourceAreas = new Map<string, SourceStopArea>();
  for (const stop of sources.stops) {
    if (stop.locationType === 1) sourceAreas.set(stop.stopId, { stop, platformIds: [] });
  }
  for (const stop of sources.stops) {
    if (stop.locationType !== 0) continue;
    const parent = stop.parentStation === null ? undefined : sourceAreas.get(stop.parentStation);
    if (parent) parent.platformIds.push(stop.stopId);
    else sourceAreas.set(stop.stopId, { stop, platformIds: [stop.stopId] });
  }

  const routeOfTrip = new Map(sources.trips.map((trip) => [trip.tripId, trip.routeId]));
  const routesAt = new Map<string, Set<string>>();
  for (const { tripId, stopId } of sources.stopTimes) {
    const routeId = routeOfTrip.get(tripId);
    if (routeId === undefined) continue;
    const routes = routesAt.get(stopId) ?? new Set();
    routes.add(routeId);
    routesAt.set(stopId, routes);
  }

  const areas = groupSamePlaces([...sourceAreas.values()]).map((group): StopArea => {
    const [{ stop }] = group.sort(byPreference) as [SourceStopArea, ...SourceStopArea[]];
    const platformIds = group.flatMap((area) => area.platformIds).sort();
    const routeIds = new Set(platformIds.flatMap((id) => [...(routesAt.get(id) ?? [])]));
    return {
      id: urlId(stop.stopId),
      name: stop.name,
      lat: stop.lat,
      lon: stop.lon,
      commune: sources.communeAt(stop.lat, stop.lon),
      platformIds,
      routeIds: [...routeIds].sort(),
    };
  });
  areas.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (let i = 1; i < areas.length; i++) {
    const id = areas[i]?.id;
    if (id === areas[i - 1]?.id)
      throw new Error(`Identifiant de zone d'arrêt en double : « ${id} »`);
  }
  return areas;
}
