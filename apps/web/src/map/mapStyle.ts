import type { AddLayerObject } from "maplibre-gl";
import type { ReactNode } from "react";
import type { TraceCollection } from "./lineMapData.ts";

export type ColorScheme = "light" | "dark";

/** Styles OpenFreeMap retenus par l'ADR 0006. Leurs tuiles portent l'attribution requise. */
export function basemapStyleUrl(scheme: ColorScheme): string {
  return `https://tiles.openfreemap.org/styles/${scheme === "light" ? "positron" : "dark"}`;
}

/**
 * Source GeoJSON et ses calques, ajoutés au-dessus du fond de carte dans l'ordre de la liste.
 * Le tracé, les zones d'arrêt et les véhicules en sont.
 */
export type MapOverlay = {
  id: string;
  /** GeoJSON, que MapLibre type sans `readonly`. */
  data: unknown;
  /** Chaque calque lit la source `id`. */
  layers: readonly AddLayerObject[];
  /** Bulle ouverte par un appui sur un élément de `layers`, repéré par sa propriété `id`. */
  popup?: OverlayPopup;
  /** Icônes des calques `symbol`, ajoutées avant eux et après chaque changement de style. */
  images?: readonly OverlayImage[];
};

export type OverlayImage = {
  id: string;
  /** Appelé dans le navigateur seulement : peut dessiner sur un canvas. */
  draw: () => ImageData;
  /** Pixels de l'image par pixel CSS. */
  pixelRatio: number;
};

export type OverlayPopup = {
  /** Calques sensibles à l'appui, sous-ensemble de `layers`. */
  layers: readonly string[];
  /** Contenu de la bulle, null pour ne rien ouvrir. Devenu null, il ferme la bulle ouverte. */
  content: (featureId: string) => ReactNode;
  /** Dans la zone de toucher, le calque le plus prioritaire l'emporte sur le plus proche. 0 par défaut. */
  priority?: number;
  /** Position actuelle d'un élément qui bouge : la bulle ouverte la suit. */
  locate?: (featureId: string) => readonly [lon: number, lat: number] | null;
};

export const TRACE_OVERLAY_ID = "trace";

/** Texte principal de tokens.css : le contraste maximal avec le fond de carte du thème. */
export const CASING_COLOR: Record<ColorScheme, string> = { light: "#111111", dark: "#F4F3EF" };

type LineWidth = NonNullable<
  NonNullable<Extract<AddLayerObject, { type: "line" }>["paint"]>["line-width"]
>;

/** Épaisseur du trait selon le zoom : fin sur la vue d'ensemble, lisible dans une rue. */
const width = (atZoom11: number, atZoom16: number): LineWidth => [
  "interpolate",
  ["linear"],
  ["zoom"],
  11,
  atZoom11,
  16,
  atZoom16,
];

/**
 * Tracé du sens : `route_color` brute, sans la correction des pastilles qui ne vaut que sous un
 * texte, posée sur un liseré qui la détache du fond, pour les lignes blanches et jaune pâle.
 */
export function traceOverlay(
  trace: TraceCollection,
  color: string,
  scheme: ColorScheme,
): MapOverlay {
  const layout = { "line-cap": "round", "line-join": "round" } as const;
  return {
    id: TRACE_OVERLAY_ID,
    data: trace,
    layers: [
      {
        id: "trace-casing",
        type: "line",
        source: TRACE_OVERLAY_ID,
        layout,
        paint: { "line-color": CASING_COLOR[scheme], "line-width": width(5, 10) },
      },
      {
        id: "trace-line",
        type: "line",
        source: TRACE_OVERLAY_ID,
        layout,
        paint: { "line-color": color, "line-width": width(3, 6) },
      },
    ],
  };
}
