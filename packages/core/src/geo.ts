/** Point en degrés décimaux (WGS 84). */
export interface LatLon {
  lat: number;
  lon: number;
}

const RADIANS = Math.PI / 180;
const EARTH_RADIUS_METERS = 6_371_000;

/** Distance à vol d'oiseau, par approximation équirectangulaire : au mètre près à l'échelle d'une agglomération. */
export function distanceMeters(a: LatLon, b: LatLon): number {
  const x = (b.lon - a.lon) * RADIANS * Math.cos(((a.lat + b.lat) / 2) * RADIANS);
  const y = (b.lat - a.lat) * RADIANS;
  return EARTH_RADIUS_METERS * Math.hypot(x, y);
}
