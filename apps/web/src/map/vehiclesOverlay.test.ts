import { describe, expect, it, vi } from "vitest";
import { CASING_COLOR } from "./mapStyle.ts";
import type { VehicleCollection } from "./vehicleDisplay.ts";
import {
  DIMMED_OPACITY,
  iconPixelRatio,
  VEHICLES_OVERLAY_ID,
  vehiclesOverlay,
} from "./vehiclesOverlay.ts";

const vehicles: VehicleCollection = { type: "FeatureCollection", features: [] };

describe("vehiclesOverlay", () => {
  const overlay = vehiclesOverlay(vehicles, "#123E8B", "dark", {});
  const [layer] = overlay.layers;

  it("dessine les véhicules d'une source à part, avec une icône par présence du cap", () => {
    expect(overlay.id).toBe(VEHICLES_OVERLAY_ID);
    expect(overlay.data).toBe(vehicles);
    expect(overlay.images?.map((image) => image.id)).toEqual([
      "vehicle-heading-#123E8B",
      "vehicle-#123E8B",
    ]);
    expect(layer).toMatchObject({
      type: "symbol",
      source: VEHICLES_OVERLAY_ID,
      layout: {
        "icon-image": ["case", ["get", "heading"], "vehicle-heading-#123E8B", "vehicle-#123E8B"],
        "icon-rotate": ["get", "bearing"],
        "icon-rotation-alignment": "map",
        "icon-allow-overlap": true,
      },
    });
  });

  it("ouvre la bulle d'un véhicule touché sur son icône", () => {
    expect(overlay.popup?.layers).toEqual([layer?.id]);
  });

  it("change d'icône avec la couleur de la ligne", () => {
    const other = vehiclesOverlay(vehicles, "#E2001A", "dark", {});
    expect(other.images?.map((image) => image.id)).toEqual([
      "vehicle-heading-#E2001A",
      "vehicle-#E2001A",
    ]);
  });

  it("dessine l'icône à la densité de l'écran, entière, de 1 à 3", () => {
    expect(iconPixelRatio(undefined)).toBe(1);
    expect(iconPixelRatio(0.5)).toBe(1);
    expect(iconPixelRatio(1)).toBe(1);
    expect(iconPixelRatio(1.5)).toBe(2);
    expect(iconPixelRatio(2.625)).toBe(3);
    expect(iconPixelRatio(4)).toBe(3);
  });

  it("estompe les véhicules marqués comme anciens", () => {
    expect(layer).toMatchObject({
      paint: { "icon-opacity": ["case", ["get", "dimmed"], DIMMED_OPACITY, 1] },
    });
  });

  it("garde la couleur de la ligne et le liseré du thème", () => {
    // Le dessin passe par un canvas, absent des tests : on vérifie ce qu'il reçoit.
    const paints: string[] = [];
    const context = {
      scale() {},
      translate() {},
      beginPath() {},
      moveTo() {},
      arc() {},
      closePath() {},
      stroke() {
        paints.push(`trait ${this.strokeStyle}`);
      },
      fill() {
        paints.push(`fond ${this.fillStyle}`);
      },
      fillStyle: "",
      strokeStyle: "",
      getImageData: () => ({}) as ImageData,
    };
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
    try {
      overlay.images?.[0]?.draw();
    } finally {
      vi.unstubAllGlobals();
    }
    expect(paints).toEqual([`trait ${CASING_COLOR.dark}`, "trait #FFFFFF", "fond #123E8B"]);
  });
});
