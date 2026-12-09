import { describe, expect, it } from "vitest";
import { requiredDataFiles } from "./lighthousePages.ts";

describe("requiredDataFiles", () => {
  it("demande le fichier de départs d'une page arrêt et le fichier d'une page ligne", () => {
    expect(
      requiredDataFiles([
        "http://localhost:5178/",
        "http://localhost:5178/arret/tcar-st-tarts",
        "http://localhost:5178/ligne/tcar-90",
      ]),
    ).toEqual([
      { url: "http://localhost:5178/arret/tcar-st-tarts", file: "departures/tcar-st-tarts.json" },
      { url: "http://localhost:5178/ligne/tcar-90", file: "lines/tcar-90.json" },
    ]);
  });

  it("refuse une URL qui ne correspond à aucun écran", () => {
    expect(() => requiredDataFiles(["http://localhost:5178/arrets/x"])).toThrow("/arrets/x");
  });
});
