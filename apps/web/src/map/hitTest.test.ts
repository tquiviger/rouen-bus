import { describe, expect, it } from "vitest";
import { nearestFeature } from "./hitTest.ts";

describe("nearestFeature", () => {
  const candidate = (id: string, x: number, y: number) => ({ id, point: { x, y } });

  it("retient l'élément le plus proche de l'appui", () => {
    const found = nearestFeature(
      [candidate("loin", 20, 0), candidate("près", 3, 4), candidate("moyen", 0, 10)],
      { x: 0, y: 0 },
      22,
    );
    expect(found?.id).toBe("près");
  });

  it("ignore ce qui est hors de la zone de toucher", () => {
    expect(nearestFeature([candidate("loin", 30, 0)], { x: 0, y: 0 }, 22)).toBeNull();
    expect(nearestFeature([], { x: 0, y: 0 }, 22)).toBeNull();
  });

  it("préfère un élément prioritaire à un élément plus proche dans la zone", () => {
    const stop = { id: "arrêt", point: { x: 2, y: 0 }, priority: 0 };
    const vehicle = { id: "véhicule", point: { x: 15, y: 15 }, priority: 1 };
    expect(nearestFeature([stop, vehicle], { x: 0, y: 0 }, 22)?.id).toBe("véhicule");
  });

  it("ne retient pas un élément prioritaire hors de la zone", () => {
    const stop = { id: "arrêt", point: { x: 2, y: 0 }, priority: 0 };
    const vehicle = { id: "véhicule", point: { x: 30, y: 0 }, priority: 1 };
    expect(nearestFeature([stop, vehicle], { x: 0, y: 0 }, 22)?.id).toBe("arrêt");
  });
});
