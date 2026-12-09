import type { LineDetails, LineDirection, LonLat } from "@rouen-bus/core";

export type TraceFeature = {
  type: "Feature";
  properties: Record<string, never>;
  geometry: { type: "LineString"; coordinates: readonly LonLat[] };
};

export type TraceCollection = {
  type: "FeatureCollection";
  features: readonly TraceFeature[];
};

export type StopFeature = {
  type: "Feature";
  properties: {
    /** Identifiant de la zone d'arrêt, celui de son URL. */
    id: string;
    name: string;
    commune: string | null;
    /** Terminus principal du sens (au moins 10 % de ses trajets). */
    terminus: boolean;
  };
  geometry: { type: "Point"; coordinates: LonLat };
};

export type StopCollection = {
  type: "FeatureCollection";
  /** Terminus en dernier : MapLibre les dessine au-dessus des autres zones d'arrêt. */
  features: readonly StopFeature[];
};

/** Ouest, sud, est, nord : l'ordre des LngLatBounds de MapLibre. */
export type Bounds = readonly [west: number, south: number, east: number, north: number];

/** Ce que la carte dessine pour un sens. */
export type LineMapData = {
  trace: TraceCollection;
  stops: StopCollection;
  /** Tracé et zones d'arrêt. null quand le sens n'a ni l'un ni les autres : la carte garde son cadrage. */
  bounds: Bounds | null;
  /** Libellé de chaque sens par direction_id, pour la bulle d'un véhicule de l'un ou l'autre. */
  termini: Termini;
};

export type Termini = Readonly<Partial<Record<0 | 1, string>>>;

/**
 * Données à dessiner pour le sens `directionIndex` de la ligne. `focusStopAreaId` : zone d'arrêt
 * dessinée par le calque de la mise au point, absente des autres zones mais comptée dans l'emprise.
 */
export function lineMapData(
  details: LineDetails,
  directionIndex: number,
  focusStopAreaId?: string,
): LineMapData {
  const direction = details.directions[directionIndex];
  const polylines = (direction?.trace ?? []).filter((polyline) => polyline.length >= 2);
  const stops = direction ? stopFeatures(details, direction) : [];
  const shownStops = stops.filter((feature) => feature.properties.id !== focusStopAreaId);
  return {
    trace: {
      type: "FeatureCollection",
      features: polylines.map((coordinates) => ({
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates },
      })),
    },
    stops: { type: "FeatureCollection", features: shownStops },
    bounds: boundsOf([
      ...polylines.flat(),
      ...stops.map((feature) => feature.geometry.coordinates),
    ]),
    termini: terminiOf(details.directions),
  };
}

/** Un direction_id porté par plusieurs sens n'a pas de libellé : la bulle ne devine pas. */
function terminiOf(directions: readonly LineDirection[]): Termini {
  const termini: Partial<Record<0 | 1, string>> = {};
  for (const id of [0, 1] as const) {
    const matching = directions.filter((direction) => direction.direction === id);
    if (matching.length === 1 && matching[0]) termini[id] = matching[0].label;
  }
  return termini;
}

/** Un point par zone d'arrêt, même desservie deux fois par une boucle. */
function stopFeatures(details: LineDetails, direction: LineDirection): StopFeature[] {
  const termini = new Set(
    [...direction.from, ...direction.to].map((terminus) => terminus.stopAreaId),
  );
  const features = [...new Set(direction.stops)].flatMap((id): StopFeature[] => {
    const area = details.stopAreas[id];
    if (!area) return [];
    return [
      {
        type: "Feature",
        properties: { id, name: area.name, commune: area.commune, terminus: termini.has(id) },
        geometry: { type: "Point", coordinates: [area.lon, area.lat] },
      },
    ];
  });
  return [
    ...features.filter((feature) => !feature.properties.terminus),
    ...features.filter((feature) => feature.properties.terminus),
  ];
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
