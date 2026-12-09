import type { Line, ServiceDates, StopDepartures } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { formatWait } from "../design/formatWait.ts";
import fixture from "./stopBoard.fixture.json" with { type: "json" };
import { createStopBoard, type StopBoard } from "./stopBoard.ts";

// Extrait réel du 11 au 14 décembre 2026 (vendredi à lundi) : Théâtre des Arts (Métro, T1, 27,
// 33) et Boulingrin (Métro, 305).
const lines = fixture.lines as Line[];
const serviceDates = fixture.serviceDates as ServiceDates;
const theatre = fixture.stops.theatre as unknown as StopDepartures;
const boulingrin = fixture.stops.boulingrin as unknown as StopDepartures;

const boardAt = (departures: StopDepartures, iso: string): StopBoard =>
  createStopBoard({ departures, serviceDates, lines })(new Date(iso));

/** Lignes, sens et attentes, tels que la page les affiche. */
function summary(board: StopBoard, now: string) {
  return board.lines.map((block) => ({
    line: block.line.shortName,
    rows: block.rows.map((row) => ({
      label: row.label,
      waits: row.departures.map((departure) => formatWait(departure.scheduledAt, new Date(now))),
    })),
  }));
}

describe("createStopBoard", () => {
  it("donne les trois prochains passages de chaque sens, lignes dans l'ordre du réseau", () => {
    const now = "2026-12-11T07:00:00Z"; // vendredi 08:00 à Rouen
    expect(summary(boardAt(theatre, now), now)).toEqual([
      {
        line: "Métro",
        rows: [
          { label: "Georges Braque ou Technopôle", waits: ["1 min", "4 min", "8 min"] },
          { label: "Boulingrin", waits: ["< 1 min", "3 min", "7 min"] },
        ],
      },
      {
        line: "T1",
        rows: [
          { label: "CHU Charles Nicolle", waits: ["2 min", "6 min", "10 min"] },
          { label: "Mont aux Malades", waits: ["< 1 min", "4 min", "7 min"] },
        ],
      },
      { line: "27", rows: [{ label: "Bel Air", waits: ["10 min", "28 min", "46 min"] }] },
      {
        line: "33",
        rows: [
          { label: "Hôtel de Ville", waits: ["< 1 min", "15 min", "30 min"] },
          { label: "François Truffaut", waits: ["10 min", "25 min", "40 min"] },
        ],
      },
    ]);
  });

  it("garde après minuit les trajets de la veille, horaires GTFS au-delà de 24:00", () => {
    const now = "2026-12-11T23:10:00Z"; // samedi 00:10, journée de service du vendredi
    const metro = boardAt(theatre, now).lines[0];
    const technopole = metro?.rows[0]?.departures[0];
    expect(technopole).toMatchObject({ serviceDate: "20261211", terminus: "Technopôle" });
    // 24:15 du vendredi : samedi 00:15 à Rouen.
    expect(technopole?.scheduledAt).toEqual(new Date("2026-12-11T23:15:00Z"));
    expect(metro?.rows[0]?.serviceEnded).toBe(false);
  });

  it("signale la fin de service d'un sens et donne l'heure de reprise", () => {
    const now = "2026-12-11T21:00:00Z"; // vendredi 22:00 : la 27 a fini à 21:30
    const board = boardAt(theatre, now);
    const bus27 = board.lines.find((block) => block.line.shortName === "27")?.rows[0];
    expect(bus27?.serviceEnded).toBe(true);
    expect(formatWait(bus27?.departures[0]?.scheduledAt ?? new Date(0), new Date(now))).toBe(
      "demain 06:15",
    );
    expect(board.lines[0]?.rows[0]?.serviceEnded).toBe(false);
    expect(board.status).toBe("running");
  });

  it("signale la fin de service de l'arrêt quand tous ses sens ont fini", () => {
    // La 33 ne circule pas le week-end : reprise le lundi.
    const only33 = { ...theatre, groups: theatre.groups.filter((g) => g.line === "tcar-33") };
    const now = "2026-12-11T20:00:00Z"; // vendredi 21:00
    const board = boardAt(only33, now);
    expect(board.status).toBe("serviceEnded");
    expect(summary(board, now)).toEqual([
      {
        line: "33",
        rows: [
          { label: "Hôtel de Ville", waits: ["14/12 06:10", "14/12 06:30", "14/12 06:45"] },
          { label: "François Truffaut", waits: ["14/12 06:20", "14/12 06:45", "14/12 07:00"] },
        ],
      },
    ]);
  });

  it("ne signale pas de fin de service avant un premier passage proche", () => {
    const only27 = { ...theatre, groups: theatre.groups.filter((g) => g.line === "tcar-27") };
    const board = boardAt(only27, "2026-12-12T05:00:00Z"); // samedi 06:00, premier bus à 06:15
    expect(board.lines[0]?.rows[0]?.serviceEnded).toBe(false);
    expect(board.status).toBe("running");
  });

  it("explique pourquoi une ligne n'a qu'un sens", () => {
    const now = "2026-12-11T07:00:00Z";
    const singles = (board: StopBoard) =>
      board.lines.map((block) => [block.line.shortName, block.singleDirection]);
    // Le Métro part de Boulingrin ; la 305 n'y passe que dans un sens, en cours de trajet.
    expect(singles(boardAt(boulingrin, now))).toEqual([
      ["Métro", "startingPoint"],
      ["305", "oneWay"],
    ]);
    expect(singles(boardAt(theatre, now))).toEqual([
      ["Métro", null],
      ["T1", null],
      ["27", "startingPoint"],
      ["33", null],
    ]);
  });

  it("liste tous les passages par heure, toutes lignes et tous sens confondus", () => {
    const now = "2026-12-11T07:00:00Z";
    const byTime = boardAt(theatre, now).byTime;
    expect(byTime).toHaveLength(30);
    expect(
      byTime
        .slice(0, 6)
        .map(
          (d) => `${d.line.shortName} ${d.terminus} ${formatWait(d.scheduledAt, new Date(now))}`,
        ),
    ).toEqual([
      "Métro Boulingrin < 1 min",
      "T1 Mont aux Malades < 1 min",
      "33 Hôtel de Ville < 1 min",
      "Métro Technopôle 1 min",
      "T1 CHU Charles Nicolle 2 min",
      "Métro Boulingrin 3 min",
    ]);
    const times = byTime.map((d) => d.scheduledAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("indique un arrêt sans aucun passage", () => {
    const empty: StopDepartures = { stopAreaId: "tcar-vide", services: [], groups: [] };
    expect(boardAt(empty, "2026-12-11T07:00:00Z")).toEqual({
      lines: [],
      byTime: [],
      status: "empty",
    });
  });
});

describe("createStopBoard, cas construits", () => {
  const line: Line = {
    id: "tcar-90",
    shortName: "Métro",
    longName: "Métro",
    color: "#123E8B",
    textColor: "#FFFFFF",
    mode: "metro",
  };
  const stop = (dates: readonly string[], times: readonly number[]) =>
    createStopBoard({
      lines: [line],
      serviceDates: { S: dates },
      departures: {
        stopAreaId: "tcar-test",
        services: ["S"],
        groups: [
          {
            line: "tcar-90",
            direction: 0,
            headsign: "Boulingrin ROUEN",
            stopId: "TCAR:TEST",
            departures: times.map((time, i) => [time, 0, `T${i}`, 3] as const),
          },
        ],
      },
    });

  it("suit le passage à l'heure d'été : l'horaire 08:00 reste 08:00 à Rouen", () => {
    const board = stop(["20270328"], [8 * 3600])(new Date("2027-03-28T05:00:00Z"));
    // 08:00 à l'heure d'été (UTC+2).
    expect(board.lines[0]?.rows[0]?.departures[0]?.scheduledAt).toEqual(
      new Date("2027-03-28T06:00:00Z"),
    );
  });

  it("suit le passage à l'heure d'hiver pour un trajet après minuit", () => {
    // Journée du samedi 30 octobre 2027 ; 26:30 tombe après le recul de 03:00 à 02:00.
    const board = stop(["20271030"], [26.5 * 3600])(new Date("2027-10-30T22:00:00Z"));
    // Origine de la journée : minuit heure d'été (22:00 UTC) ; + 26 h 30 = 00:30 UTC le 31.
    expect(board.lines[0]?.rows[0]?.departures[0]?.scheduledAt).toEqual(
      new Date("2027-10-31T00:30:00Z"),
    );
  });

  it("n'affiche pas un sens sans passage dans les 7 prochains jours", () => {
    const board = stop(["20261220"], [8 * 3600])(new Date("2026-12-11T07:00:00Z"));
    expect(board.status).toBe("empty");
    expect(stop(["20261217"], [8 * 3600])(new Date("2026-12-11T07:00:00Z")).status).toBe(
      "serviceEnded",
    );
  });
});
