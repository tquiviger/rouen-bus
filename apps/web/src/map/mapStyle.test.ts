import { describe, expect, it } from "vitest";
import { parseHex, ratio } from "../design/contrast.ts";
import { basemapStyleUrl, TRACE_OVERLAY_ID, traceOverlay } from "./mapStyle.ts";

// Fond des styles OpenFreeMap, relevé dans `background` le 8 décembre 2026.
const BASEMAP_BACKGROUND = { light: "#f2f3f0", dark: "#0c0c0c" } as const;

const trace = { type: "FeatureCollection", features: [] } as const;

describe("basemapStyleUrl", () => {
  it("prend positron en clair et dark en sombre (ADR 0006)", () => {
    expect(basemapStyleUrl("light")).toBe("https://tiles.openfreemap.org/styles/positron");
    expect(basemapStyleUrl("dark")).toBe("https://tiles.openfreemap.org/styles/dark");
  });
});

describe("traceOverlay", () => {
  const paint = (scheme: "light" | "dark", color: string) => {
    const overlay = traceOverlay(trace, color, scheme);
    return overlay.layers.map(
      (layer) => (layer as { paint?: Record<string, unknown> }).paint?.["line-color"] as string,
    );
  };

  it("dessine la couleur GTFS brute sur un liseré, liseré dessous", () => {
    const overlay = traceOverlay(trace, "#FDC300", "light");
    expect(overlay.id).toBe(TRACE_OVERLAY_ID);
    expect(overlay.data).toBe(trace);
    expect(overlay.layers.map((layer) => layer.id)).toEqual(["trace-casing", "trace-line"]);
    expect(paint("light", "#FDC300")[1]).toBe("#FDC300");
  });

  it.each(["light", "dark"] as const)(
    "détache en %s le liseré du fond de carte, même pour une ligne blanche",
    (scheme) => {
      const [casing] = paint(scheme, "#FFFFFF");
      expect(ratio(parseHex(casing ?? ""), parseHex(BASEMAP_BACKGROUND[scheme]))).toBeGreaterThan(
        10,
      );
    },
  );
});
