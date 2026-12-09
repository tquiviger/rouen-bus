import type { LineDetails } from "@rouen-bus/core";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseHex, ratio } from "../design/contrast.ts";
import metro from "../line/metro.fixture.json" with { type: "json" };
import { createNavigator } from "../router/navigator.ts";
import { RouterProvider } from "../router/Router.tsx";
import { lineMapData } from "./lineMapData.ts";
import type { ColorScheme } from "./mapStyle.ts";
import { STOPS_OVERLAY_ID, stopsOverlay } from "./stopsOverlay.tsx";

// Fond des styles OpenFreeMap, relevé dans `background` le 8 décembre 2026.
const BASEMAP_BACKGROUND = { light: "#f2f3f0", dark: "#0c0c0c" } as const;

const { stops } = lineMapData(metro as unknown as LineDetails, 0);

const render = (node: ReactNode) =>
  renderToStaticMarkup(
    <RouterProvider
      navigator={createNavigator({
        pathname: () => "/ligne/tcar-91",
        push: () => {},
        onPopState: () => {},
        scrollToTop: () => {},
        transition: (update) => update(),
      })}
    >
      {node}
    </RouterProvider>,
  );

type Paint = Record<string, unknown>;
const circles = (scheme: ColorScheme, color = "#E2001A") =>
  stopsOverlay(stops, color, scheme).layers.map(
    (layer) => (layer as { paint?: Paint }).paint ?? {},
  );

describe("stopsOverlay", () => {
  it("dessine les zones d'arrêt du sens depuis leur source", () => {
    const overlay = stopsOverlay(stops, "#E2001A", "light");
    expect(overlay.id).toBe(STOPS_OVERLAY_ID);
    expect(overlay.data).toBe(stops);
    expect(overlay.popup?.layers.length).toBeGreaterThan(0);
  });

  it("cercle de blanc la couleur de la ligne, terminus plus grands", () => {
    const top = circles("light").at(-1) ?? {};
    expect(top["circle-color"]).toBe("#FFFFFF");
    expect(top["circle-stroke-color"]).toBe("#E2001A");
    expect(JSON.stringify(top["circle-radius"])).toContain('["get","terminus"]');
  });

  it.each(["light", "dark"] as const)(
    "détache en %s chaque zone d'arrêt du fond de carte, même pour une ligne blanche",
    (scheme) => {
      const [casing] = circles(scheme, "#FFFFFF");
      const edge = (casing?.["circle-color"] as string) ?? "";
      expect(ratio(parseHex(edge), parseHex(BASEMAP_BACKGROUND[scheme]))).toBeGreaterThan(10);
    },
  );

  it("ouvre une bulle avec le nom, la commune et un lien vers la page de la zone d'arrêt", () => {
    const html = render(stopsOverlay(stops, "#E2001A", "light").popup?.content("tcar-st-braqu"));
    expect(html).toContain("Georges Braque");
    expect(html).toContain("Grand-Quevilly");
    expect(html).toMatch(/<a [^>]*href="\/arret\/tcar-st-braqu"[^>]*>Voir l&#x27;arrêt<\/a>/);
  });

  it("n'ouvre rien pour une zone d'arrêt inconnue", () => {
    expect(stopsOverlay(stops, "#E2001A", "light").popup?.content("inconnue")).toBeNull();
  });
});
