import type { Route } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { buildLineRoutes } from "./line-routes.ts";

function route(routeId: string, agencyId: string, type = 3): Route {
  return {
    routeId,
    agencyId,
    shortName: routeId,
    longName: routeId,
    type,
    color: "#E6007E",
    textColor: "#FFFFFF",
  };
}

describe("buildLineRoutes", () => {
  it("associe l'identifiant d'URL de chaque ligne à son exploitant et à son route_id", () => {
    const lineRoutes = buildLineRoutes([
      route("TCAR:90", "TCAR", 1),
      route("TAE:F9", "TAE"),
      route("TNI:330", "TNI"),
    ]);

    expect(lineRoutes).toEqual({
      "tcar-90": { operator: "TCAR", routeIds: ["TCAR:90"] },
      "tae-f9": { operator: "TAE", routeIds: ["TAE:F9"] },
      "tni-330": { operator: "TNI", routeIds: ["TNI:330"] },
    });
  });

  it("refuse une ligne sans exploitant, qui passerait pour non couverte", () => {
    expect(() => buildLineRoutes([route("TCAR:90", "", 1)])).toThrow(/TCAR:90/);
  });
});
