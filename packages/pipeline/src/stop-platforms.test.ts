import type { StopArea } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { buildStopPlatforms } from "./stop-platforms.ts";

function stopArea(id: string, platformIds: string[], routeIds: string[]): StopArea {
  return { id, name: id, lat: 49.44, lon: 1.09, commune: null, platformIds, routeIds };
}

describe("buildStopPlatforms", () => {
  it("associe chaque zone d'arrêt desservie aux stop_id de ses quais, tous exploitants confondus", () => {
    const platforms = buildStopPlatforms([
      stopArea("tcar-st-tarts", ["TAE:9105", "TCAR:TARTS1"], ["TAE:F9", "TCAR:90"]),
      stopArea("tcar-st-depot", ["TCAR:DEPOT1"], []),
    ]);

    expect(platforms).toEqual({ "tcar-st-tarts": ["TAE:9105", "TCAR:TARTS1"] });
  });
});
