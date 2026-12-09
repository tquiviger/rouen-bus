import { describe, expect, it } from "vitest";
import { type LineDirection, tripPassages } from "./line-details.ts";

const DIRECTION: LineDirection = {
  direction: 0,
  label: "C ou D",
  from: [],
  to: [],
  stops: ["a", "b", "c", "d"],
  variants: [
    [0, 1, 2],
    [0, 1, 3],
  ],
  trips: [],
  trace: [],
};

describe("tripPassages", () => {
  it("décode les rangs de la variante et les heures en secondes à partir des écarts", () => {
    expect(tripPassages(DIRECTION, [0, 1, 8 * 60, 2, 5])).toEqual([
      { row: 0, time: 8 * 3600 },
      { row: 1, time: 8 * 3600 + 2 * 60 },
      { row: 3, time: 8 * 3600 + 7 * 60 },
    ]);
  });

  it("rejette un trajet dont le nombre d'heures ne correspond pas à sa variante", () => {
    expect(() => tripPassages(DIRECTION, [0, 1, 480, 2])).toThrow("3 arrêts");
    expect(() => tripPassages(DIRECTION, [0, 1, 480, 2, 5, 1])).toThrow("3 arrêts");
  });

  it("rejette une variante inconnue", () => {
    expect(() => tripPassages(DIRECTION, [0, 2, 480, 1, 1])).toThrow("Variante inconnue");
  });
});
