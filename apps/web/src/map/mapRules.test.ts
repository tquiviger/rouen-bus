import type { LineVehicle, LineVehicles } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { FIT_OPTIONS, focusFrame, initialCamera, isFatalMapError, ROUEN } from "./mapRules.ts";
import metroVehicles from "./metroVehicles.fixture.json" with { type: "json" };

const metro = metroVehicles as LineVehicles;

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

  it("s'ouvre centrée sur la zone d'arrêt mise au point, assez près pour lire les rues", () => {
    const focus = {
      stopArea: { id: "tcar-st-tarts", name: "Théâtre des Arts", lon: 1.09, lat: 49.44 },
      departures: [],
      stopAreaNames: new Map(),
    };
    expect(initialCamera([1, 49.3, 1.2, 49.5], focus)).toEqual({ center: [1.09, 49.44], zoom: 15 });
    expect(initialCamera(null, focus)).toEqual({ center: [1.09, 49.44], zoom: 15 });
  });

  it("plafonne le zoom du cadrage, pour une emprise réduite à un point", () => {
    expect(FIT_OPTIONS.maxZoom).toBe(16);
  });
});

describe("focusFrame", () => {
  const stopArea = { id: "tcar-st-tarts", name: "Théâtre des Arts", lon: 1.09333, lat: 49.4431 };
  const vehicle = (lon: number, lat: number) =>
    ({ ...(metro.vehicles[0] as LineVehicle), lon, lat }) as LineVehicle;
  const departure = (tripId: string) => ({
    tripId,
    scheduledAt: new Date("2026-12-11T07:10:00Z"),
    wait: "3 min",
    kind: "realtime" as const,
  });

  it("englobe la zone d'arrêt et le véhicule du premier passage qui en a un", () => {
    expect(
      focusFrame(stopArea, [
        { departure: departure("A"), vehicle: null, labelled: false },
        { departure: departure("B"), vehicle: vehicle(1.05824, 49.41616), labelled: true },
        { departure: departure("C"), vehicle: vehicle(1.2, 49.5), labelled: true },
      ]),
    ).toEqual([1.05824, 49.41616, 1.09333, 49.4431]);
  });

  it("ne cadre rien tant qu'aucun passage n'a de véhicule", () => {
    expect(
      focusFrame(stopArea, [{ departure: departure("A"), vehicle: null, labelled: false }]),
    ).toBeNull();
    expect(focusFrame(stopArea, [])).toBeNull();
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
