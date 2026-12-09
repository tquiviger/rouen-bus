import type { AddLayerObject } from "maplibre-gl";
import type { Termini } from "./lineMapData.ts";
import { CASING_COLOR, type ColorScheme, type MapOverlay } from "./mapStyle.ts";
import type { VehicleCollection } from "./vehicleDisplay.ts";
import { vehiclePopup } from "./vehiclePopup.tsx";

export const VEHICLES_OVERLAY_ID = "vehicles";
const ICON_LAYER = "vehicles-icon";
const LABEL_LAYER = "vehicles-label";

/** Fond de tokens.css, autour du texte principal (CASING_COLOR) : contraste maximal. */
export const LABEL_HALO: Record<ColorScheme, string> = { light: "#F4F3EF", dark: "#121211" };

/** Opacité d'un véhicule d'un flux ancien. */
export const DIMMED_OPACITY = 0.4;

/** Densité de l'écran arrondie au-dessus, de 1 à 3 : au-delà, l'œil ne voit plus la différence. */
export function iconPixelRatio(devicePixelRatio: number | undefined): number {
  return Math.min(3, Math.max(1, Math.ceil(devicePixelRatio ?? 1)));
}

/** Demi-côté de l'icône, en pixels CSS : la pointe du cap et le liseré y tiennent. */
const HALF = 19;
const RADIUS = 8;
/** Épaisseur du filet blanc, puis du liseré autour, en pixels CSS. */
const CASING = 1.5;
const TIP = 15;
/** Comme le remplissage des zones d'arrêt. */
const WHITE = "#FFFFFF";

/**
 * Véhicules du sens : disques à la couleur de la ligne, cerclés du liseré du tracé, avec une
 * pointe orientée selon le cap. Au-dessus des zones d'arrêt. Les positions sautent d'un relevé
 * au suivant, sans animation. Un appui ouvre leur bulle, avant celle d'une zone d'arrêt voisine.
 * `labels` (mise au point) : chaque véhicule porte au-dessus de lui son attente (`wait`).
 */
export function vehiclesOverlay(
  vehicles: VehicleCollection,
  color: string,
  scheme: ColorScheme,
  termini: Termini,
  { labels = false }: { labels?: boolean } = {},
): MapOverlay {
  const casing = CASING_COLOR[scheme];
  const ratio = iconPixelRatio(globalThis.devicePixelRatio);
  // Le thème n'y figure pas : en changer recharge le style, qui efface les icônes.
  const headingImage = `vehicle-heading-${color}`;
  const plainImage = `vehicle-${color}`;
  return {
    id: VEHICLES_OVERLAY_ID,
    data: vehicles,
    images: [
      {
        id: headingImage,
        draw: () => drawVehicle(color, casing, true, ratio),
        pixelRatio: ratio,
      },
      { id: plainImage, draw: () => drawVehicle(color, casing, false, ratio), pixelRatio: ratio },
    ],
    layers: [
      {
        id: ICON_LAYER,
        type: "symbol",
        source: VEHICLES_OVERLAY_ID,
        layout: {
          "icon-image": ["case", ["get", "heading"], headingImage, plainImage],
          "icon-rotate": ["get", "bearing"],
          // Cap par rapport au nord : la carte ne tourne pas, la pointe suit la rue.
          "icon-rotation-alignment": "map",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
        paint: { "icon-opacity": ["case", ["get", "dimmed"], DIMMED_OPACITY, 1] },
      },
      ...(labels ? [labelLayer(scheme)] : []),
    ],
    popup: vehiclePopup(vehicles, termini, [ICON_LAYER]),
  };
}

/**
 * Attente au-dessus de l'icône, hors de portée de sa pointe, toujours affichée. Jamais estompée :
 * elle vient de la liste, pas du flux des positions. Hors de la zone de toucher du véhicule.
 */
function labelLayer(scheme: ColorScheme): AddLayerObject {
  return {
    id: LABEL_LAYER,
    type: "symbol",
    source: VEHICLES_OVERLAY_ID,
    layout: {
      "text-field": ["get", "wait"],
      "text-font": ["Noto Sans Bold"],
      "text-size": 14,
      "text-anchor": "bottom",
      "text-offset": [0, -1.3],
      "text-allow-overlap": true,
      "text-ignore-placement": true,
    },
    paint: {
      "text-color": CASING_COLOR[scheme],
      "text-halo-color": LABEL_HALO[scheme],
      "text-halo-width": 2,
    },
  };
}

/** Icône pointée vers le nord ; MapLibre la tourne du cap. */
function drawVehicle(color: string, casing: string, heading: boolean, ratio: number): ImageData {
  const size = HALF * 2 * ratio;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D indisponible");
  context.scale(ratio, ratio);
  context.translate(HALF, HALF);
  drop(context, RADIUS, heading ? TIP : 0);
  context.lineJoin = "round";
  // Liseré du thème autour d'un filet blanc : le disque se détache du fond et du tracé, même
  // pour une ligne foncée sur fond sombre ou pâle sur fond clair.
  context.lineWidth = CASING * 4;
  context.strokeStyle = casing;
  context.stroke();
  context.lineWidth = CASING * 2;
  context.strokeStyle = WHITE;
  context.stroke();
  context.fillStyle = color;
  context.fill();
  return context.getImageData(0, 0, size, size);
}

/** Disque de rayon `radius`, prolongé vers le haut jusqu'à `tip` quand `tip` est non nul. */
function drop(context: CanvasRenderingContext2D, radius: number, tip: number): void {
  context.beginPath();
  if (tip > 0) {
    // Tangentes à partir de la pointe : le contour reste lisse.
    const angle = Math.acos(radius / tip);
    const start = -Math.PI / 2 + angle;
    context.moveTo(0, -tip);
    context.arc(0, 0, radius, start, start + 2 * Math.PI - 2 * angle);
    context.closePath();
  } else {
    context.arc(0, 0, radius, 0, 2 * Math.PI);
  }
}
