import type { Bounds } from "./lineMapData.ts";
import type { MapFocus } from "./mapFocus.ts";
import type { FollowedDeparture } from "./vehicleDisplay.ts";

/** Hôtel de ville de Rouen, [longitude, latitude]. */
export const ROUEN: readonly [number, number] = [1.0993, 49.4431];

/**
 * Cadrage sur un tracé : à droite et en bas, de quoi dégager le zoom et l'attribution. Le zoom
 * plafonné garde lisible une emprise réduite à un point.
 */
export const FIT_OPTIONS = {
  padding: { top: 32, right: 72, bottom: 64, left: 32 },
  maxZoom: 16,
} as const;

export type InitialCamera =
  | { bounds: Bounds; fitBoundsOptions: typeof FIT_OPTIONS }
  | { center: readonly [number, number]; zoom: number };

/** Zoom d'une carte mise au point : un peu plus d'un kilomètre de large sur un téléphone. */
const FOCUS_ZOOM = 15;

/**
 * Cadrage sur la zone d'arrêt et un véhicule : en haut et à gauche, de quoi loger l'étiquette
 * du véhicule. Jamais plus près que l'ouverture, pour un véhicule déjà à l'arrêt.
 */
export const FOCUS_FIT_OPTIONS = {
  padding: { top: 48, right: 72, bottom: 64, left: 48 },
  maxZoom: FOCUS_ZOOM,
} as const;

/**
 * Vue d'ouverture de la carte : la zone d'arrêt mise au point, sinon le tracé. Sans l'un ni
 * l'autre, Rouen : MapLibre montrerait le monde entier.
 */
export function initialCamera(bounds: Bounds | null, focus?: MapFocus): InitialCamera {
  if (focus) return { center: [focus.stopArea.lon, focus.stopArea.lat], zoom: FOCUS_ZOOM };
  return bounds ? { bounds, fitBoundsOptions: FIT_OPTIONS } : { center: ROUEN, zoom: 11 };
}

/**
 * Cadrage d'une carte mise au point sur sa zone d'arrêt et le véhicule du premier passage qui en
 * a un, null s'il n'y en a aucun. La carte ne l'applique qu'une fois : ensuite, l'usager la
 * déplace sans qu'elle recadre.
 */
export function focusFrame(
  stopArea: MapFocus["stopArea"],
  followed: readonly FollowedDeparture[],
): Bounds | null {
  const vehicle = followed.find((entry) => entry.vehicle !== null)?.vehicle;
  if (!vehicle) return null;
  return [
    Math.min(stopArea.lon, vehicle.lon),
    Math.min(stopArea.lat, vehicle.lat),
    Math.max(stopArea.lon, vehicle.lon),
    Math.max(stopArea.lat, vehicle.lat),
  ];
}

/**
 * Seul l'échec du style laisse la carte vide. Une tuile, une police ou un sprite manquant
 * n'empêche pas de lire le tracé, et MapLibre retente les tuiles seul.
 */
export function isFatalMapError(event: object, styleLoaded: boolean): boolean {
  return !styleLoaded && !("sourceId" in event) && !("tile" in event);
}
