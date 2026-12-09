import type { LineDetails, LonLat } from "@rouen-bus/core";

export type TraceFeature = {
  type: "Feature";
  properties: Record<string, never>;
  geometry: { type: "LineString"; coordinates: readonly LonLat[] };
};

export type TraceCollection = {
  type: "FeatureCollection";
  features: readonly TraceFeature[];
};

/** Ouest, sud, est, nord : l'ordre des LngLatBounds de MapLibre. */
export type Bounds = readonly [west: number, south: number, east: number, north: number];

/** Ce que la carte dessine pour un sens. Les zones d'arrêt viendront avec #78. */
export type LineMapData = {
  trace: TraceCollection;
  /** null quand le sens n'a aucun tracé : la carte garde son cadrage. */
  bounds: Bounds | null;
};

/** Données à dessiner pour le sens `directionIndex` de la ligne. */
export function lineMapData(details: LineDetails, directionIndex: number): LineMapData {
  const polylines = (details.directions[directionIndex]?.trace ?? []).filter(
    (polyline) => polyline.length >= 2,
  );
  return {
    trace: {
      type: "FeatureCollection",
      features: polylines.map((coordinates) => ({
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates },
      })),
    },
    bounds: boundsOf(polylines.flat()),
  };
}

function boundsOf(points: readonly LonLat[]): Bounds | null {
  if (points.length === 0) return null;
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lon, lat] of points) {
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return [west, south, east, north];
}
