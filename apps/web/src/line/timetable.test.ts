import type { LineDetails, ServiceDates } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import metroJson from "./metro.fixture.json" with { type: "json" };
import serviceDatesJson from "./serviceDates.fixture.json" with { type: "json" };
import {
  buildTimetable,
  clampDate,
  defaultTimetableDate,
  delayToNextMinute,
  feedDateRange,
  nextPassageColumns,
} from "./timetable.ts";

const metro = metroJson as unknown as LineDetails;
const serviceDates = serviceDatesJson as ServiceDates;

/** Samedi : service REGEN_49, dont deux trajets partent après minuit vers Technopôle. */
const SATURDAY = "20261212";
const BOULINGRIN = 0;
const TECHNOPOLE = 19;
const GEORGES_BRAQUE = 30;

/** Mardi ordinaire, pour les lignes construites dans les tests. */
const DAY = "20261208";

/** Ligne à un sens et un service « S », zones d'arrêt nommées par leur identifiant. */
function syntheticLine(direction: {
  stops: string[];
  variants: number[][];
  trips: number[][];
}): LineDetails {
  return {
    line: metro.line,
    services: ["S"],
    stopAreas: Object.fromEntries(
      direction.stops.map((id) => [
        id,
        { name: id, commune: null, lat: 49.44, lon: 1.09, connections: [] },
      ]),
    ),
    directions: [{ direction: 0, label: "", from: [], to: [], trace: [], ...direction }],
  };
}

const labels = (cells: readonly ({ label: string } | null)[]) =>
  cells.map((cell) => cell?.label ?? null);

describe("buildTimetable", () => {
  it("ne garde que les trajets des services qui circulent à la date", () => {
    const timetable = buildTimetable(metro, 0, serviceDates, SATURDAY);
    expect(timetable.columns).toHaveLength(29);
    expect(timetable.rows).toHaveLength(31);
    expect(timetable.rows[BOULINGRIN]?.name).toBe("Boulingrin");
    expect(labels(timetable.rows[BOULINGRIN]?.cells ?? []).slice(0, 3)).toEqual([
      "07:07",
      "09:22",
      "10:05",
    ]);
  });

  it("laisse vide la cellule d'un arrêt que le trajet ne dessert pas", () => {
    const timetable = buildTimetable(metro, 0, serviceDates, SATURDAY);
    // Premier trajet : branche Georges Braque, ne passe pas par Technopôle.
    expect(timetable.rows[TECHNOPOLE]?.cells[0]).toBeNull();
    expect(timetable.rows[GEORGES_BRAQUE]?.cells[0]?.label).toBe("07:33");
  });

  it("affiche à l'heure de Paris les passages d'après minuit, en dernières colonnes", () => {
    const timetable = buildTimetable(metro, 0, serviceDates, SATURDAY);
    expect(labels(timetable.rows[BOULINGRIN]?.cells ?? []).slice(-2)).toEqual(["00:11", "00:21"]);
    expect(timetable.rows[BOULINGRIN]?.cells.at(-1)?.at).toBe(
      Date.parse("2026-12-13T00:21:00+01:00"),
    );
  });

  it("n'a aucune colonne un jour sans service", () => {
    expect(buildTimetable(metro, 0, serviceDates, "20300101").columns).toEqual([]);
  });

  it("repère les terminus par une lettre, dans l'ordre des terminus du sens", () => {
    const timetable = buildTimetable(metro, 0, serviceDates, SATURDAY);
    expect(timetable.termini).toEqual([
      { letter: "A", name: "Technopôle" },
      { letter: "B", name: "Georges Braque" },
    ]);
    expect(timetable.columns[0]?.terminus).toEqual({ letter: "B", name: "Georges Braque" });
  });

  it("garde les mêmes lettres d'une date à l'autre, quel que soit le nombre de trajets", () => {
    // 28 décembre : 9 trajets vers Georges Braque, 6 vers Technopôle, 2 vers Saint-Julien.
    expect(buildTimetable(metro, 0, serviceDates, "20261228").termini).toEqual([
      { letter: "A", name: "Technopôle" },
      { letter: "B", name: "Georges Braque" },
      { letter: "C", name: "Saint-Julien" },
    ]);
  });

  it("ne dépasse pas Z : les terminus suivants n'ont que leur nom", () => {
    const names = Array.from({ length: 28 }, (_, index) => `T${String(index).padStart(2, "0")}`);
    const details = syntheticLine({
      stops: names,
      variants: names.map((_, row) => [row]),
      trips: names.map((_, row) => [0, row, 600 + row]),
    });
    const { termini } = buildTimetable(details, 0, { S: [DAY] }, DAY);
    expect(termini.map((terminus) => terminus.letter)).toEqual([
      ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ",
      null,
      null,
    ]);
    expect(termini.at(-1)?.name).toBe("T27");
  });

  it("ignore un trajet sans passage", () => {
    const details = syntheticLine({
      stops: ["A", "B"],
      variants: [[0, 1], []],
      trips: [
        [0, 0, 600, 5],
        [0, 1],
      ],
    });
    expect(buildTimetable(details, 0, { S: [DAY] }, DAY).columns).toHaveLength(1);
  });

  it("marque l'heure dès qu'elle change d'une colonne à l'autre, même en reculant", () => {
    // Colonnes triées à l'arrêt C : le trajet partiel part de B plus tôt que le précédent de A.
    const details = syntheticLine({
      stops: ["A", "B", "C"],
      variants: [
        [0, 1, 2],
        [1, 2],
      ],
      trips: [
        [0, 0, 540, 10, 10],
        [0, 1, 530, 35],
        [0, 0, 560, 10, 10],
      ],
    });
    const { columns } = buildTimetable(details, 0, { S: [DAY] }, DAY);
    expect(columns.map((column) => column.hour)).toEqual(["9 h", "8 h", "9 h"]);
  });

  it("n'attribue pas de lettre quand tous les trajets vont au même terminus", () => {
    const sunday = buildTimetable(metro, 1, serviceDates, "20261213");
    expect(sunday.termini).toEqual([]);
    expect(sunday.columns[0]?.terminus).toEqual({ letter: null, name: "Boulingrin" });
  });

  it("marque l'heure de départ à la première colonne de chaque heure", () => {
    const { columns } = buildTimetable(metro, 0, serviceDates, SATURDAY);
    expect(columns.slice(0, 4).map((column) => column.hour)).toEqual([
      "7 h",
      "9 h",
      "10 h",
      "11 h",
    ]);
    expect(columns.slice(-2).map((column) => column.hour)).toEqual(["0 h", null]);
  });

  it("place les passages au bon instant le jour du passage à l'heure d'été", () => {
    const timetable = buildTimetable(metro, 0, serviceDates, "20270328");
    const first = timetable.rows[BOULINGRIN]?.cells[0];
    expect(first?.label).toBe("06:15");
    expect(first?.at).toBe(Date.parse("2027-03-28T06:15:00+02:00"));
  });
});

describe("nextPassageColumns", () => {
  const timetable = buildTimetable(metro, 0, serviceDates, SATURDAY);
  const nextLabels = (now: string) =>
    nextPassageColumns(timetable, new Date(now)).map((column, row) =>
      column === null ? null : (timetable.rows[row]?.cells[column]?.label ?? "?"),
    );

  it("donne à chaque arrêt son premier passage à venir", () => {
    const next = nextLabels("2026-12-12T09:30:00+01:00");
    expect(next[BOULINGRIN]).toBe("10:05");
    expect(next[GEORGES_BRAQUE]).toBe("12:18");
  });

  it("compte un passage à la minute même comme à venir", () => {
    expect(nextLabels("2026-12-12T10:05:00+01:00")[BOULINGRIN]).toBe("10:05");
  });

  it("trouve les passages d'après minuit dans la grille de la veille", () => {
    expect(nextLabels("2026-12-13T00:15:00+01:00")[BOULINGRIN]).toBe("00:21");
  });

  it("n'en donne aucun une fois le service terminé", () => {
    expect(nextLabels("2026-12-13T02:00:00+01:00").every((column) => column === null)).toBe(true);
  });

  it("n'en donne aucun pour une date à venir", () => {
    expect(nextLabels("2026-12-11T12:00:00+01:00").every((column) => column === null)).toBe(true);
  });
});

describe("defaultTimetableDate", () => {
  it("prend la date du jour à Paris", () => {
    // Mercredi 00:30 à Paris, 23:30 UTC la veille ; la grille du mardi n'a pas de trajet après minuit.
    expect(defaultTimetableDate(metro, serviceDates, new Date("2026-12-08T23:30:00Z"))).toBe(
      "20261209",
    );
  });

  it("garde la veille tant qu'un de ses trajets d'après minuit reste à venir", () => {
    expect(defaultTimetableDate(metro, serviceDates, new Date("2026-12-13T00:15:00+01:00"))).toBe(
      SATURDAY,
    );
    expect(defaultTimetableDate(metro, serviceDates, new Date("2026-12-13T00:50:00+01:00"))).toBe(
      "20261213",
    );
  });
});

describe("feedDateRange", () => {
  it("borne le sélecteur aux dates couvertes par les services", () => {
    expect(feedDateRange(serviceDates)).toEqual({ min: "20261208", max: "20270620" });
  });

  it("est vide sans aucune date", () => {
    expect(feedDateRange({})).toBeNull();
  });
});

describe("clampDate", () => {
  const range = { min: "20261208", max: "20270620" };

  it("ramène une date saisie hors des bornes à la borne la plus proche", () => {
    expect(clampDate("20200101", range)).toBe("20261208");
    expect(clampDate("20300101", range)).toBe("20270620");
  });

  it("garde une date dans les bornes, ou toute date sans bornes", () => {
    expect(clampDate("20270101", range)).toBe("20270101");
    expect(clampDate("20300101", null)).toBe("20300101");
  });
});

describe("delayToNextMinute", () => {
  it("attend jusqu'à la minute suivante", () => {
    expect(delayToNextMinute(new Date("2026-12-08T10:15:42.500Z"))).toBe(17_500);
    expect(delayToNextMinute(new Date("2026-12-08T10:15:00.000Z"))).toBe(60_000);
  });
});
