import { describe, expect, it } from "vitest";
import { badgeColors } from "./badgeColors.ts";
import { contrastRatio } from "./contrast.ts";

const channels = (hex: string) =>
  [1, 3, 5].map((i) => Number.parseInt(hex.replace(/^#/, "").slice(i - 1, i + 1), 16));

describe("badgeColors", () => {
  it("garde la paire GTFS quand elle atteint 4,5:1 (T5)", () => {
    expect(badgeColors({ color: "003048", textColor: "ffffff" })).toEqual({
      background: "#003048",
      text: "#FFFFFF",
    });
  });

  it.each([
    ["33", "00A983"],
    ["F9", "248BCB"],
    ["T1", "E63027"],
  ])("assombrit juste assez le fond de la ligne %s sous un texte blanc", (_line, color) => {
    const { background, text } = badgeColors({ color, textColor: "ffffff" });

    expect(text).toBe("#FFFFFF");
    expect(contrastRatio(background, text)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(background, text)).toBeLessThan(4.7);
    const before = channels(color);
    channels(background).forEach((c, i) => {
      expect(c).toBeLessThanOrEqual(before[i] ?? 0);
    });
  });

  it("éclaircit le fond sous un texte foncé (ligne 26)", () => {
    const { background, text } = badgeColors({ color: "0069B4", textColor: "1d1d1b" });

    expect(text).toBe("#1D1D1B");
    expect(contrastRatio(background, text)).toBeGreaterThanOrEqual(4.5);
    const before = channels("0069B4");
    channels(background).forEach((c, i) => {
      expect(c).toBeGreaterThanOrEqual(before[i] ?? 0);
    });
  });

  it("applique les valeurs par défaut du GTFS quand les couleurs sont vides", () => {
    expect(badgeColors({ color: "", textColor: "" })).toEqual({
      background: "#FFFFFF",
      text: "#000000",
    });
  });

  it("rend lisible un texte blanc sur un fond absent (ligne 530 de TNI)", () => {
    const { background, text } = badgeColors({ color: "", textColor: "FFFFFF" });

    expect(text).toBe("#FFFFFF");
    expect(contrastRatio(background, text)).toBeGreaterThanOrEqual(4.5);
  });

  it("choisit un texte blanc sur un fond foncé sans couleur de texte, sans toucher au fond", () => {
    expect(badgeColors({ color: "29235C", textColor: "" })).toEqual({
      background: "#29235C",
      text: "#FFFFFF",
    });
  });

  it("choisit un texte noir sur un fond clair à la couleur de texte mal formée", () => {
    expect(badgeColors({ color: "FDC300", textColor: "noir" })).toEqual({
      background: "#FDC300",
      text: "#000000",
    });
  });

  it("traite une couleur mal formée comme une couleur absente", () => {
    expect(badgeColors({ color: "F00", textColor: "blanc" })).toEqual({
      background: "#FFFFFF",
      text: "#000000",
    });
  });

  // Toutes les paires distinctes de routes.txt (GTFS Astuce de décembre 2026).
  it.each([
    ["FDC300", "000000"],
    ["CD1922", "FFFFFF"],
    ["234391", "FFFFFF"],
    ["009F61", "FFFFFF"],
    ["75462D", "FFFFFF"],
    ["98C21D", "000000"],
    ["D6056F", "FFFFFF"],
    ["248BCB", "FFFFFF"],
    ["D3D800", "000000"],
    ["38B4B6", "000000"],
    ["E6007E", "FFFFFF"],
    ["A2559D", "FFFFFF"],
    ["FFDD00", "1D1D1B"],
    ["EC6408", "FFFFFF"],
    ["AFCA0B", "1D1D1B"],
    ["00ACE5", "FFFFFF"],
    ["008F5B", "FFFFFF"],
    ["0090D7", "FFFFFF"],
    ["F8AE4C", "1D1D1B"],
    ["74B95B", "1D1D1B"],
    ["C29FCB", "1D1D1B"],
    ["FDC300", "1D1D1B"],
    ["F4A3AF", "1D1D1B"],
    ["0069B4", "1D1D1B"],
    ["00A983", "FFFFFF"],
    ["D3D800", "1D1D1B"],
    ["9BD5E3", "1D1D1B"],
    ["FFFFFF", "1D1D1B"],
    ["", ""],
    ["D20A11", "1D1D1B"],
    ["123E8B", "FFFFFF"],
    ["E63027", "FFFFFF"],
    ["6D1C74", "FFFFFF"],
    ["F5C500", "1D1D1B"],
    ["003048", "FFFFFF"],
    ["29235C", "FFDE00"],
    ["0BBBEF", "FFFFFF"],
    ["", "FFFFFF"],
  ])("rend lisible la paire réelle %s / %s", (color, textColor) => {
    const { background, text } = badgeColors({ color, textColor });

    expect(contrastRatio(background, text)).toBeGreaterThanOrEqual(4.5);
  });
});
