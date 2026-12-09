import { describe, expect, it } from "vitest";
import { distanceMeters } from "./geo.ts";

describe("distanceMeters", () => {
  it("mesure à vol d'oiseau, au mètre près à l'échelle de l'agglomération", () => {
    // Théâtre des Arts → Gare Rue Verte : 1 203,6 m par la formule de haversine.
    const theatre = { lat: 49.43902, lon: 1.08881 };
    const gare = { lat: 49.44896, lon: 1.0954 };
    expect(distanceMeters(theatre, gare)).toBeCloseTo(1_203.6, 0);
  });

  it("vaut zéro au même point et ne dépend pas du sens", () => {
    const a = { lat: 49.44, lon: 1.09 };
    const b = { lat: 49.45, lon: 1.1 };
    expect(distanceMeters(a, a)).toBe(0);
    expect(distanceMeters(a, b)).toBe(distanceMeters(b, a));
  });
});
