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
});
