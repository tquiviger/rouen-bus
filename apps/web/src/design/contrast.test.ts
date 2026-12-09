import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast.ts";

describe("contrastRatio", () => {
  it("vaut 21 entre le noir et le blanc", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
  });

  it("ne dépend pas de l'ordre des couleurs", () => {
    expect(contrastRatio("#FFFFFF", "#000000")).toBeCloseTo(21, 5);
  });

  it("donne 4,48:1 pour #777777 sur blanc, juste sous le seuil AA", () => {
    expect(contrastRatio("#777777", "#FFFFFF")).toBeCloseTo(4.48, 2);
  });

  it("accepte les valeurs GTFS sans dièse ni majuscules", () => {
    expect(contrastRatio("777777", "ffffff")).toBeCloseTo(4.48, 2);
  });
});
