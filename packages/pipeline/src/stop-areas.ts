import { createHash } from "node:crypto";
import type { Commune, Stop, StopArea, StopTime, Trip } from "@rouen-bus/core";

export interface StopAreaSources {
  stops: readonly Stop[];
  trips: readonly Pick<Trip, "tripId" | "routeId">[];
  stopTimes:
    | Iterable<Pick<StopTime, "tripId" | "stopId">>
    | AsyncIterable<Pick<StopTime, "tripId" | "stopId">>;
  communeAt: (lat: number, lon: number) => Commune | null;
}

/** Zone d'arrêt d'un seul exploitant, ou quai sans parent qui en tient lieu, avec ses quais. */
interface SourceStopArea {
  stop: Stop;
  platformIds: string[];
}

/** Zones désignant le même lieu, la zone de référence en tête. */
type Group = [SourceStopArea, ...SourceStopArea[]];

/** Distance à la zone de référence sous laquelle une zone de même nom normalisé la rejoint. */
const SAME_NAME_MAX_METERS = 250;
/** Distance à la zone de référence sous laquelle une zone la rejoint, quel que soit son nom. */
const ANY_NAME_MAX_METERS = 20;
/** Ordre de préférence des exploitants pour le nom, la position et l'identifiant d'une zone fusionnée. */
const OPERATOR_PRIORITY = ["TCAR", "TAE", "TNI"];

function urlId(stopId: string): string {
  return stopId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function shortHash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 6);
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

function isSamePlace(reference: Stop, candidate: Stop, distance: number): boolean {
  if (distance <= ANY_NAME_MAX_METERS) return true;
  return (
    distance <= SAME_NAME_MAX_METERS &&
    normalizedName(reference.name) === normalizedName(candidate.name)
  );
}

function operatorRank(stopId: string): number {
  const separator = stopId.indexOf(":");
  const rank = separator === -1 ? -1 : OPERATOR_PRIORITY.indexOf(stopId.slice(0, separator));
  return rank === -1 ? OPERATOR_PRIORITY.length : rank;
}

function byPreference(a: SourceStopArea, b: SourceStopArea): number {
  const rank = operatorRank(a.stop.stopId) - operatorRank(b.stop.stopId);
  if (rank !== 0) return rank;
  return a.stop.stopId < b.stop.stopId ? -1 : 1;
}

/**
 * Regroupe les zones qui désignent le même lieu. Chaque zone est comparée à la référence
 * des groupes déjà formés (la zone préférée), jamais à leurs autres membres : un groupe ne
 * peut pas s'étendre de proche en proche. Une zone proche de plusieurs références rejoint
 * la plus proche.
 */
function groupSamePlaces(areas: readonly SourceStopArea[]): Group[] {
  const groups: Group[] = [];
  for (const area of [...areas].sort(byPreference)) {
    let nearest: SourceStopArea[] | undefined;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const group of groups) {
      const distance = distanceMeters(group[0].stop, area.stop);
      if (distance < nearestDistance && isSamePlace(group[0].stop, area.stop, distance)) {
        [nearest, nearestDistance] = [group, distance];
      }
    }
    if (nearest) nearest.push(area);
    else groups.push([area]);
  }
  return groups;
}

async function routesByStop(
  sources: Pick<StopAreaSources, "trips" | "stopTimes">,
): Promise<Map<string, Set<string>>> {
  const routeOfTrip = new Map(sources.trips.map((trip) => [trip.tripId, trip.routeId]));
  const routesAt = new Map<string, Set<string>>();
  for await (const { tripId, stopId } of sources.stopTimes) {
    const routeId = routeOfTrip.get(tripId);
    if (routeId === undefined) continue;
    const routes = routesAt.get(stopId) ?? new Set();
    routes.add(routeId);
    routesAt.set(stopId, routes);
  }
  return routesAt;
}

/**
 * Identifiants d'URL d'identifiants GTFS (stop_id, route_id). Si deux identifiants donnent le même,
 * le premier dans l'ordre lexicographique le garde et les autres reçoivent un suffixe tiré du leur.
 */
export function assignIds(referenceStopIds: readonly string[]): Map<string, string> {
  const byBase = new Map<string, string[]>();
  for (const stopId of [...referenceStopIds].sort()) {
    const base = urlId(stopId);
    byBase.set(base, [...(byBase.get(base) ?? []), stopId]);
  }
  const ids = new Map<string, string>();
  for (const [base, stopIds] of byBase) {
    stopIds.forEach((stopId, index) => {
      const suffix = index === 0 && base !== "" ? "" : shortHash(stopId);
      ids.set(stopId, [base, suffix].filter(Boolean).join("-"));
    });
  }
  return ids;
}

/**
 * Construit les zones d'arrêt du réseau à partir des tables GTFS.
 * Les zones dupliquées entre exploitants sont fusionnées : la zone de l'exploitant préféré
 * donne son nom, sa position et son identifiant à la zone fusionnée.
 */
export async function buildStopAreas(sources: StopAreaSources): Promise<StopArea[]> {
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
  // Une zone sans quai n'a aucun passage : elle ne doit pas représenter un groupe.
  const withPlatforms = [...sourceAreas.values()].filter((area) => area.platformIds.length > 0);

  const routesAt = await routesByStop(sources);
  const groups = groupSamePlaces(withPlatforms);
  const ids = assignIds(groups.map(([reference]) => reference.stop.stopId));

  const areas = groups.map((group): StopArea => {
    const [{ stop }] = group;
    const platformIds = group.flatMap((area) => area.platformIds).sort();
    const routeIds = new Set(platformIds.flatMap((id) => [...(routesAt.get(id) ?? [])]));
    return {
      id: ids.get(stop.stopId) ?? urlId(stop.stopId),
      name: stop.name,
      lat: stop.lat,
      lon: stop.lon,
      commune: sources.communeAt(stop.lat, stop.lon),
      platformIds,
      routeIds: [...routeIds].sort(),
    };
  });
  return areas.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
