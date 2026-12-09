import type { ColorScheme, MapOverlay } from "./mapStyle.ts";
import { CASING_COLOR } from "./mapStyle.ts";
import { STOP_FILL } from "./stopsOverlay.tsx";

/**
 * Mise au point de la carte sur la zone d'arrêt d'où l'usager l'ouvre (page arrêt). Calculée par
 * la page et passée en données : la carte n'importe aucune valeur de la page arrêt.
 */
export type MapFocus = {
  /** Zone d'arrêt de la page : position et nom. */
  stopArea: { id: string; name: string; lon: number; lat: number };
  /** Passages listés pour le sens, dans l'ordre de la liste. */
  departures: readonly FocusDeparture[];
  /** Noms des zones d'arrêt, par StopArea.id, tirés de l'index de recherche. */
  stopAreaNames: ReadonlyMap<string, string>;
};

export type FocusDeparture = {
  tripId: string;
  /** Heure prévue : le même trajet revient chaque jour de son service. */
  scheduledAt: Date;
  /** Attente telle que la liste l'affiche (« 3 min », « 14:32 ») : la carte ne recalcule rien. */
  wait: string;
  kind: "realtime" | "theoretical" | "cancelled";
};

export const FOCUS_STOP_OVERLAY_ID = "focus-stop";

/**
 * Zone d'arrêt de la page : plus grande que les autres zones du tracé, pleine de la couleur de la
 * ligne quand elles sont creuses, sans bulle (l'usager y est déjà).
 */
export function focusStopOverlay(
  { id, name, lon, lat }: MapFocus["stopArea"],
  color: string,
  scheme: ColorScheme,
): MapOverlay {
  return {
    id: FOCUS_STOP_OVERLAY_ID,
    data: {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { id, name },
          geometry: { type: "Point", coordinates: [lon, lat] },
        },
      ],
    },
    layers: [
      {
        id: "focus-stop-casing",
        type: "circle",
        source: FOCUS_STOP_OVERLAY_ID,
        paint: {
          "circle-color": CASING_COLOR[scheme],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 11, 16, 16],
        },
      },
      {
        id: "focus-stop-circle",
        type: "circle",
        source: FOCUS_STOP_OVERLAY_ID,
        paint: {
          "circle-color": color,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 6, 16, 9.5],
          // Anneau du blanc des autres zones d'arrêt.
          "circle-stroke-color": STOP_FILL,
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 11, 3, 16, 4],
        },
      },
    ],
  };
}
