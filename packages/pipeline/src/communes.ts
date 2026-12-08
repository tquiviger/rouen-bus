import type { Commune } from "@rouen-bus/core";

/** Position GeoJSON : [longitude, latitude]. */
type Position = [number, number];
/** Contour extérieur puis trous éventuels. */
type PolygonRings = Position[][];

/** Contours communaux au format GeoJSON, tels que versionnés dans data/communes.geojson. */
export interface CommuneBoundaries {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    properties: Commune;
    geometry:
      | { type: "Polygon"; coordinates: PolygonRings }
      | { type: "MultiPolygon"; coordinates: PolygonRings[] };
  }[];
}

/** Lancer de rayon : un point sur un bord peut tomber d'un côté ou de l'autre. */
function ringContains(ring: readonly Position[], lon: number, lat: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as Position;
    const [xj, yj] = ring[j] as Position;
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function polygonContains(rings: PolygonRings, lon: number, lat: number): boolean {
  const [outer, ...holes] = rings;
  if (!outer || !ringContains(outer, lon, lat)) return false;
  return !holes.some((hole) => ringContains(hole, lon, lat));
}

/**
 * Les contours simplifiés de deux communes voisines laissent entre eux des interstices
 * de quelques mètres : un point qui y tombe revient à la commune la plus proche.
 */
const GAP_MAX_METERS = 50;

/** Distance en mètres d'un point à un anneau, en projection équirectangulaire locale. */
function distanceToRing(ring: readonly Position[], lon: number, lat: number): number {
  const metersPerDegree = 111_195;
  const xScale = metersPerDegree * Math.cos((lat * Math.PI) / 180);
  let min = Number.POSITIVE_INFINITY;
  for (let i = 1; i < ring.length; i++) {
    const [lon1, lat1] = ring[i - 1] as Position;
    const [lon2, lat2] = ring[i] as Position;
    const [x1, y1] = [(lon1 - lon) * xScale, (lat1 - lat) * metersPerDegree];
    const [x2, y2] = [(lon2 - lon) * xScale, (lat2 - lat) * metersPerDegree];
    const [dx, dy] = [x2 - x1, y2 - y1];
    const length = dx * dx + dy * dy;
    const t = length === 0 ? 0 : Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / length));
    min = Math.min(min, Math.hypot(x1 + t * dx, y1 + t * dy));
  }
  return min;
}

function polygonsOf(geometry: CommuneBoundaries["features"][number]["geometry"]): PolygonRings[] {
  return geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
}

/** Renvoie une fonction qui donne la commune contenant un point, ou null. */
export function createCommuneLocator(
  boundaries: CommuneBoundaries,
): (lat: number, lon: number) => Commune | null {
  const communes = boundaries.features.map(({ properties, geometry }) => ({
    commune: { code: properties.code, name: properties.name },
    polygons: polygonsOf(geometry),
  }));
  return (lat, lon) => {
    const containing = communes.find(({ polygons }) =>
      polygons.some((rings) => polygonContains(rings, lon, lat)),
    );
    if (containing) return containing.commune;
    let nearest: Commune | null = null;
    let nearestDistance = GAP_MAX_METERS;
    for (const { commune, polygons } of communes) {
      for (const ring of polygons.flat()) {
        const distance = distanceToRing(ring, lon, lat);
        if (distance <= nearestDistance) [nearest, nearestDistance] = [commune, distance];
      }
    }
    return nearest;
  };
}
