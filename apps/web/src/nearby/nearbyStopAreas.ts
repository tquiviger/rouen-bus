import {
  distanceMeters,
  type LatLon,
  type Line,
  type SearchIndex,
  type SearchStopArea,
} from "@rouen-bus/core";

/** Rayon des arrêts à proximité. */
export const NEARBY_RADIUS_METERS = 1_000;
/** Au-delà, sans zone d'arrêt plus proche, l'usager est tenu pour hors du réseau. */
export const FALLBACK_RADIUS_METERS = 5_000;
export const MAX_NEARBY = 5;

export type NearbyStopArea = {
  stopArea: SearchStopArea;
  lines: readonly Line[];
  /** À vol d'oiseau, en mètres. */
  distance: number;
};

/**
 * « nearby » : jusqu'à cinq zones à 1 km au plus. « nearest » : aucune à 1 km, seulement la plus
 * proche, à 5 km au plus.
 */
export type Nearby =
  | { kind: "nearby" | "nearest"; stopAreas: readonly NearbyStopArea[] }
  | { kind: "outside" };

/** Zones d'arrêt les plus proches de la position, triées par distance puis par nom. */
export function findNearby(index: SearchIndex, position: LatLon): Nearby {
  const sorted = index.stopAreas
    .map((stopArea) => ({ stopArea, distance: distanceMeters(position, stopArea) }))
    .filter(({ distance }) => distance <= FALLBACK_RADIUS_METERS)
    .sort(
      (a, b) => a.distance - b.distance || a.stopArea.name.localeCompare(b.stopArea.name, "fr"),
    );
  const withLines = ({
    stopArea,
    distance,
  }: {
    stopArea: SearchStopArea;
    distance: number;
  }): NearbyStopArea => ({
    stopArea,
    distance,
    lines: stopArea.lines.flatMap((position) => index.lines[position] ?? []),
  });

  const nearby = sorted.filter(({ distance }) => distance <= NEARBY_RADIUS_METERS);
  if (nearby.length > 0) {
    return { kind: "nearby", stopAreas: nearby.slice(0, MAX_NEARBY).map(withLines) };
  }
  const [nearest] = sorted;
  return nearest === undefined
    ? { kind: "outside" }
    : { kind: "nearest", stopAreas: [withLines(nearest)] };
}

const kilometers = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

/** Arrondie à 10 m sous 1 km (« 240 m »), au dixième de km au-delà (« 1,3 km »). */
export function formatDistance(meters: number): string {
  const tens = Math.round(meters / 10) * 10;
  if (tens < 1_000) return `${tens} m`;
  return `${kilometers.format(Math.round(meters / 100) / 10)} km`;
}
