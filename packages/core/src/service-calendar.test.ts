import { describe, expect, it } from "vitest";
import type { Calendar, CalendarDate } from "./gtfs-rows.ts";
import { buildServiceCalendar } from "./service-calendar.ts";

function added(serviceId: string, date: string): CalendarDate {
  return { serviceId, date, exceptionType: 1 };
}

describe("buildServiceCalendar", () => {
  it("renvoie les services ajoutés par calendar_dates pour une date", () => {
    const calendar = buildServiceCalendar(
      [],
      [added("SEMAINE", "20261208"), added("SAMEDI", "20261212"), added("SEMAINE", "20261209")],
    );
    expect(calendar.servicesOn("20261208")).toEqual(new Set(["SEMAINE"]));
    expect(calendar.servicesOn("20261212")).toEqual(new Set(["SAMEDI"]));
    expect(calendar.servicesOn("20261213")).toEqual(new Set());
  });

  it("applique les jours de la semaine de calendar entre ses bornes incluses", () => {
    const weekdays: Calendar = {
      serviceId: "SEMAINE",
      weekdays: [false, true, true, true, true, true, false],
      startDate: "20261207",
      endDate: "20261218",
    };
    const calendar = buildServiceCalendar([weekdays], []);
    // Lundi 7 et vendredi 18 décembre 2026 sont les bornes.
    expect(calendar.servicesOn("20261207")).toEqual(new Set(["SEMAINE"]));
    expect(calendar.servicesOn("20261218")).toEqual(new Set(["SEMAINE"]));
    expect(calendar.servicesOn("20261212")).toEqual(new Set());
    expect(calendar.servicesOn("20261206")).toEqual(new Set());
    expect(calendar.servicesOn("20261221")).toEqual(new Set());
  });

  it("laisse calendar_dates retirer ou ajouter un jour à calendar", () => {
    const weekdays: Calendar = {
      serviceId: "SEMAINE",
      weekdays: [false, true, true, true, true, true, false],
      startDate: "20261207",
      endDate: "20270103",
    };
    const calendar = buildServiceCalendar(
      [weekdays],
      [
        { serviceId: "SEMAINE", date: "20261225", exceptionType: 2 },
        { serviceId: "DIMANCHE", date: "20261225", exceptionType: 1 },
      ],
    );
    expect(calendar.servicesOn("20261225")).toEqual(new Set(["DIMANCHE"]));
    expect(calendar.servicesOn("20261224")).toEqual(new Set(["SEMAINE"]));
  });

  it("liste dans l'ordre les dates de circulation d'un service", () => {
    const weekend: Calendar = {
      serviceId: "WEEKEND",
      weekdays: [true, false, false, false, false, false, true],
      startDate: "20261212",
      endDate: "20261220",
    };
    const calendar = buildServiceCalendar(
      [weekend],
      [
        { serviceId: "WEEKEND", date: "20261213", exceptionType: 2 },
        { serviceId: "WEEKEND", date: "20261208", exceptionType: 1 },
      ],
    );
    expect(calendar.datesOf("WEEKEND")).toEqual(["20261208", "20261212", "20261219", "20261220"]);
    expect(calendar.datesOf("INCONNU")).toEqual([]);
  });

  it("rejette une date mal formée", () => {
    const calendar = buildServiceCalendar([], []);
    expect(() => calendar.servicesOn("2026-12-08")).toThrow("Date de service invalide");
    expect(() => calendar.servicesOn("20260231")).toThrow("Date de service invalide");
  });

  describe("serviceDaysAt", () => {
    const calendar = buildServiceCalendar(
      [],
      [
        added("LUNDI", "20261207"),
        added("MARDI", "20261208"),
        added("SAMEDI", "20260328"),
        added("DIMANCHE", "20260329"),
        added("SAMEDI", "20261024"),
        added("DIMANCHE", "20261025"),
      ],
    );

    it("garde la journée de la veille après minuit pour ses trajets encore en cours", () => {
      // Mardi 8 décembre 2026, 00:30 à Paris.
      const days = calendar.serviceDaysAt(new Date("2026-12-07T23:30:00Z"));
      expect(days).toEqual([
        { date: "20261207", elapsed: 24 * 3600 + 30 * 60, services: new Set(["LUNDI"]) },
        { date: "20261208", elapsed: 30 * 60, services: new Set(["MARDI"]) },
      ]);
      const monday = days[0];
      const lastTimes = {
        endsAtMidnight: 24 * 3600,
        endsAt0030: 24 * 3600 + 30 * 60,
        endsAt0110: 25 * 3600 + 10 * 60,
      };
      const running = Object.entries(lastTimes).filter(([, end]) => end >= (monday?.elapsed ?? 0));
      expect(running.map(([trip]) => trip)).toEqual(["endsAt0030", "endsAt0110"]);
    });

    it("ignore une journée sans service actif", () => {
      // Mercredi 9 décembre 2026, 10:00 à Paris : seule la veille a un service.
      const days = calendar.serviceDaysAt(new Date("2026-12-09T09:00:00Z"));
      expect(days.map((day) => day.date)).toEqual(["20261208"]);
    });

    it("ouvre la journée du dimanche dès 23:00 le samedi du passage à l'heure d'été", () => {
      // Samedi 28 mars 2026, 23:30 heure d'hiver.
      const days = calendar.serviceDaysAt(new Date("2026-03-28T22:30:00Z"));
      expect(days.map(({ date, elapsed }) => ({ date, elapsed }))).toEqual([
        { date: "20260328", elapsed: 23 * 3600 + 30 * 60 },
        { date: "20260329", elapsed: 30 * 60 },
      ]);
    });

    it("n'ouvre la journée du dimanche qu'à 01:00 heure d'été le jour du passage à l'heure d'hiver", () => {
      // Dimanche 25 octobre 2026, 00:30 heure d'été.
      const days = calendar.serviceDaysAt(new Date("2026-10-24T22:30:00Z"));
      expect(days.map(({ date, elapsed }) => ({ date, elapsed }))).toEqual([
        { date: "20261024", elapsed: 24 * 3600 + 30 * 60 },
      ]);
    });
  });
});
