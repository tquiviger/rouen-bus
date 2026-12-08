import { describe, expect, it } from "vitest";
import { parseGtfsTime } from "./gtfs-time.ts";
import { serviceTimeToInstant } from "./service-time.ts";

function instant(serviceDate: string, time: string): string {
  return serviceTimeToInstant(serviceDate, parseGtfsTime(time)).toISOString();
}

describe("serviceTimeToInstant", () => {
  it("convertit un horaire d'hiver et un horaire d'été", () => {
    expect(instant("20261208", "14:27:30")).toBe("2026-12-08T13:27:30.000Z");
    expect(instant("20260715", "08:00:00")).toBe("2026-07-15T06:00:00.000Z");
  });

  it("place 24:00:00 au minuit qui suit la date de service", () => {
    expect(instant("20261208", "00:00:00")).toBe("2026-12-07T23:00:00.000Z");
    expect(instant("20261208", "24:00:00")).toBe("2026-12-08T23:00:00.000Z");
  });

  it("place un horaire au-delà de 24:00 le lendemain", () => {
    expect(instant("20261208", "25:10:00")).toBe("2026-12-09T00:10:00.000Z");
    expect(instant("20261231", "28:15:00")).toBe("2027-01-01T03:15:00.000Z");
  });

  describe("passage à l'heure d'été (dimanche 29 mars 2026)", () => {
    it("garde les horaires de journée à l'heure civile", () => {
      expect(instant("20260329", "08:00:00")).toBe("2026-03-29T06:00:00.000Z");
    });

    it("compte les horaires de nuit depuis midi moins 12 h, soit 23:00 la veille", () => {
      expect(instant("20260329", "00:00:00")).toBe("2026-03-28T22:00:00.000Z");
      expect(instant("20260329", "03:00:00")).toBe("2026-03-29T01:00:00.000Z");
    });

    it("compte les trajets du samedi après minuit en temps écoulé", () => {
      // 25:30 le samedi : 01:30 heure d'hiver ; 27:00 : 04:00 heure d'été.
      expect(instant("20260328", "25:30:00")).toBe("2026-03-29T00:30:00.000Z");
      expect(instant("20260328", "27:00:00")).toBe("2026-03-29T02:00:00.000Z");
    });
  });

  describe("passage à l'heure d'hiver (dimanche 25 octobre 2026)", () => {
    it("garde les horaires de journée à l'heure civile", () => {
      expect(instant("20261025", "08:00:00")).toBe("2026-10-25T07:00:00.000Z");
    });

    it("compte les horaires de nuit depuis midi moins 12 h, soit 01:00 heure d'été", () => {
      expect(instant("20261025", "00:00:00")).toBe("2026-10-24T23:00:00.000Z");
      // 01:30 et 02:30 encadrent l'heure qui se répète : 02:30 heure d'été puis 02:30 heure d'hiver.
      expect(instant("20261025", "01:30:00")).toBe("2026-10-25T00:30:00.000Z");
      expect(instant("20261025", "02:30:00")).toBe("2026-10-25T01:30:00.000Z");
    });

    it("compte les trajets du samedi après minuit en temps écoulé", () => {
      expect(instant("20261024", "25:30:00")).toBe("2026-10-24T23:30:00.000Z");
    });
  });
});
