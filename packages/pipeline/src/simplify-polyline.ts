import type { LonLat } from "@rouen-bus/core";

const METERS_PER_DEGREE_LAT = 110_574;
const METERS_PER_DEGREE_LON_AT_EQUATOR = 111_320;

/**
 * Douglas-Peucker : garde les extrémités et les points à plus de toleranceMeters de la
 * polyligne simplifiée. Projection équirectangulaire autour du premier point, exacte à
 * quelques millimètres près à l'échelle d'une agglomération.
 */
export function simplifyPolyline(points: readonly LonLat[], toleranceMeters: number): LonLat[] {
  if (points.length <= 2) return [...points];
  const lonScale =
    METERS_PER_DEGREE_LON_AT_EQUATOR * Math.cos(((points[0]?.[1] ?? 0) * Math.PI) / 180);
  const xy = points.map(([lon, lat]) => [lon * lonScale, lat * METERS_PER_DEGREE_LAT] as const);
  const kept = new Uint8Array(points.length);
  kept[0] = 1;
  kept[points.length - 1] = 1;
  // Pile plutôt que récursion : une shape TAE compte jusqu'à plusieurs milliers de points.
  const stack: [number, number][] = [[0, points.length - 1]];
  for (let range = stack.pop(); range; range = stack.pop()) {
    const [first, last] = range;
    let farthest = -1;
    let maxDistance = toleranceMeters;
    for (let i = first + 1; i < last; i++) {
      const distance = segmentDistance(xy[i], xy[first], xy[last]);
      if (distance > maxDistance) {
        maxDistance = distance;
        farthest = i;
      }
    }
    if (farthest === -1) continue;
    kept[farthest] = 1;
    stack.push([first, farthest], [farthest, last]);
  }
  return points.filter((_, i) => kept[i] === 1);
}

type Xy = readonly [number, number];

/** Distance au segment, pas à la droite : un demi-tour revient près de la droite de ses extrémités. */
function segmentDistance(point: Xy | undefined, a: Xy | undefined, b: Xy | undefined): number {
  if (!point || !a || !b) return 0;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / lengthSquared));
  return Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dy);
}
