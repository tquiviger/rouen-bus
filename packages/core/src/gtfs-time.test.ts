import { describe, expect, it } from "vitest";
import { parseGtfsTime } from "./gtfs-time.ts";

describe("parseGtfsTime", () => {
  it("convertit un horaire en secondes", () => {
    expect(parseGtfsTime("14:27:30")).toBe(14 * 3600 + 27 * 60 + 30);
  });

  it("accepte les horaires au-delà de minuit", () => {
    expect(parseGtfsTime("25:10:00")).toBe(25 * 3600 + 10 * 60);
  });

  it("accepte une heure sur un chiffre", () => {
    expect(parseGtfsTime("5:48:00")).toBe(5 * 3600 + 48 * 60);
  });

  it.each(["", "14:27", "14:60:00", "14:27:00Z", "aa:bb:cc"])("rejette « %s »", (value) => {
    expect(() => parseGtfsTime(value)).toThrow("Horaire GTFS invalide");
  });
});
