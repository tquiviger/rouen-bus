import { describe, expect, it } from "vitest";
import { parseHex, ratio } from "../design/contrast.ts";
import { FOCUS_STOP_OVERLAY_ID, focusStopOverlay, type MapFocus } from "./mapFocus.ts";
import { STOPS_OVERLAY_ID, stopsOverlay } from "./stopsOverlay.tsx";

// Fond des styles OpenFreeMap, relevé dans `background` le 8 décembre 2026.
const BASEMAP_BACKGROUND = { light: "#f2f3f0", dark: "#0c0c0c" } as const;

const focus: MapFocus = {
  stopArea: { id: "tcar-st-tarts", name: "Théâtre des Arts", lon: 1.09, lat: 49.44 },
  departures: [],
  stopAreaNames: new Map(),
};

const NO_STOPS = { type: "FeatureCollection", features: [] } as const;

type Paint = Record<string, unknown>;
const paints = (overlay: ReturnType<typeof focusStopOverlay>) =>
  overlay.layers.map((layer) => (layer as { paint?: Paint }).paint ?? {});
const maxRadius = (paint: Paint | undefined) =>
  (paint?.["circle-radius"] as unknown[] | undefined)?.at(-1) as number;

describe("focusStopOverlay", () => {
  it("place la zone d'arrêt de la page à sa position, dans sa propre source", () => {
    const overlay = focusStopOverlay(focus.stopArea, "#E2001A", "light");
    expect(overlay.id).toBe(FOCUS_STOP_OVERLAY_ID);
    expect(overlay.id).not.toBe(STOPS_OVERLAY_ID);
    expect(overlay.data).toEqual({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { id: "tcar-st-tarts", name: "Théâtre des Arts" },
          geometry: { type: "Point", coordinates: [1.09, 49.44] },
        },
      ],
    });
    expect(overlay.layers.every((layer) => "source" in layer && layer.source === overlay.id)).toBe(
      true,
    );
  });

  it("n'ouvre pas de bulle : l'usager est déjà sur la page de cette zone d'arrêt", () => {
    expect(focusStopOverlay(focus.stopArea, "#E2001A", "light").popup).toBeUndefined();
  });

  it("dessine plus grand que les autres zones d'arrêt, terminus compris", () => {
    const [casing] = paints(focusStopOverlay(focus.stopArea, "#E2001A", "light"));
    // Liseré d'un terminus au zoom 16 : la plus grande zone d'arrêt du tracé.
    const [terminusCasing] = paints(stopsOverlay(NO_STOPS, "#E2001A", "light"));
    expect(JSON.stringify(terminusCasing?.["circle-radius"])).toContain(
      '16,["case",["get","terminus"],13,10]',
    );
    expect(maxRadius(casing)).toBeGreaterThan(13);
  });

  it("se remplit de la couleur de la ligne dans un anneau blanc, quand les autres sont creuses", () => {
    const [, circle] = paints(focusStopOverlay(focus.stopArea, "#E2001A", "light"));
    expect(circle?.["circle-color"]).toBe("#E2001A");
    expect(circle?.["circle-stroke-color"]).toBe("#FFFFFF");
  });

  it.each(["light", "dark"] as const)(
    "détache en %s la zone d'arrêt du fond de carte, même pour une ligne blanche",
    (scheme) => {
      const [casing] = paints(focusStopOverlay(focus.stopArea, "#FFFFFF", scheme));
      const edge = (casing?.["circle-color"] as string) ?? "";
      expect(ratio(parseHex(edge), parseHex(BASEMAP_BACKGROUND[scheme]))).toBeGreaterThan(10);
    },
  );
});
