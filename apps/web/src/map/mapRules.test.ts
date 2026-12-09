import { describe, expect, it } from "vitest";
import { FIT_OPTIONS, initialCamera, isFatalMapError, ROUEN } from "./mapRules.ts";

describe("initialCamera", () => {
  it("cadre sur l'emprise du tracé", () => {
    expect(initialCamera([1, 49.3, 1.2, 49.5])).toEqual({
      bounds: [1, 49.3, 1.2, 49.5],
      fitBoundsOptions: FIT_OPTIONS,
    });
  });

  it("montre Rouen quand le sens n'a pas de tracé, et non le monde entier", () => {
    expect(initialCamera(null)).toEqual({ center: ROUEN, zoom: 11 });
  });

  it("plafonne le zoom du cadrage, pour une emprise réduite à un point", () => {
    expect(FIT_OPTIONS.maxZoom).toBe(16);
  });
});

describe("isFatalMapError", () => {
  it("tient pour fatal l'échec du style, avant son chargement", () => {
    expect(isFatalMapError({}, false)).toBe(true);
  });

  it("ignore l'échec d'une tuile, d'une police ou d'une source", () => {
    expect(isFatalMapError({ sourceId: "openmaptiles" }, false)).toBe(false);
    expect(isFatalMapError({ tile: {} }, false)).toBe(false);
  });

  it("ignore les erreurs une fois le style chargé (sprite, tuiles retentées par MapLibre)", () => {
    expect(isFatalMapError({}, true)).toBe(false);
  });
});
