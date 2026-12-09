import type { Line, SearchIndex, ServiceDates, StopDepartures } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import type { StopAreaState } from "../stop/stopAreaFeeds.ts";
import fixture from "../stop/stopBoard.fixture.json" with { type: "json" };
import { createStopBoard } from "../stop/stopBoard.ts";
import type { DirectionFavourite, StopFavourite } from "./favouritesStore.ts";
import { HOME_STOP_DEPARTURES, homeFavourites, stopAreasToLoad } from "./homeFavourites.ts";

const lines = fixture.lines as Line[];
const theatreDepartures = fixture.stops.theatre as unknown as StopDepartures;
const index: SearchIndex = {
  lines,
  stopAreas: [
    {
      id: "tcar-st-tarts",
      name: "Théâtre des Arts",
      commune: "Rouen",
      lines: [0, 1],
      lat: 49.43902,
      lon: 1.08881,
    },
    {
      id: "tcar-st-bouli",
      name: "Boulingrin",
      commune: "Rouen",
      lines: [0],
      lat: 49.44669,
      lon: 1.10375,
    },
  ],
};
/** Vendredi 11 décembre 2026, 8 h à Paris. */
const now = new Date("2026-12-11T07:00:00Z");

function ready(departures: StopDepartures): StopAreaState {
  return {
    status: "ready",
    departures,
    board: createStopBoard({
      departures,
      serviceDates: fixture.serviceDates as ServiceDates,
      lines,
    })(now),
    realtime: "pending",
  };
}

const theatre: StopFavourite = {
  kind: "stop",
  stopAreaId: "tcar-st-tarts",
  stopName: "Théâtre des Arts",
};
const metro = (direction: 0 | 1 | null, label = "Ancien libellé"): DirectionFavourite => ({
  kind: "direction",
  stopAreaId: "tcar-st-tarts",
  stopName: "Théâtre des Arts",
  lineId: "tcar-90",
  lineName: "Métro",
  direction,
  label,
});
const theatreReady = new Map([["tcar-st-tarts", ready(theatreDepartures)]]);

describe("favoris de l'accueil", () => {
  it("charge chaque zone d'arrêt une seule fois, même visée par plusieurs favoris", () => {
    expect(stopAreasToLoad([metro(0), theatre, metro(1)])).toEqual(["tcar-st-tarts"]);
  });

  it("sépare les favoris par sens des favoris d'arrêt, chacun dans l'ordre d'ajout", () => {
    const view = homeFavourites({
      favourites: [theatre, metro(1), metro(0)],
      index,
      indexFailure: null,
      stopAreas: theatreReady,
    });

    expect(view.directions.map((card) => card.key)).toEqual([
      "direction:tcar-st-tarts:tcar-90:1",
      "direction:tcar-st-tarts:tcar-90:0",
    ]);
    expect(view.stops.map((card) => card.key)).toEqual(["stop:tcar-st-tarts"]);
  });

  it("donne pour un favori par sens les seuls passages de ce sens, avec le libellé du jour", () => {
    const [card] = homeFavourites({
      favourites: [metro(0)],
      index,
      indexFailure: null,
      stopAreas: theatreReady,
    }).directions;

    expect(card?.status).toBe("ready");
    if (card?.status !== "ready") return;
    expect(card.stopName).toBe("Théâtre des Arts");
    expect(card.line.shortName).toBe("Métro");
    expect(card.label).toBe("Georges Braque ou Technopôle");
    expect(card.row?.departures.map((departure) => departure.terminus)).toEqual([
      "Technopôle",
      "Georges Braque",
      "Technopôle",
    ]);
  });

  it("donne pour un favori d'arrêt ses prochains passages toutes lignes, triés par heure", () => {
    const [card] = homeFavourites({
      favourites: [theatre],
      index,
      indexFailure: null,
      stopAreas: theatreReady,
    }).stops;

    expect(card?.status).toBe("ready");
    if (card?.status !== "ready") return;
    expect(card.stopName).toBe("Théâtre des Arts");
    expect(card.departures).toHaveLength(HOME_STOP_DEPARTURES);
    expect(new Set(card.departures.map((departure) => departure.line.id)).size).toBeGreaterThan(1);
    const times = card.departures.map((departure) => departure.scheduledAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("attend l'index et les départs avant d'afficher un favori", () => {
    const loading = { status: "loading" } as const;
    expect(
      homeFavourites({
        favourites: [theatre, metro(0)],
        index: null,
        indexFailure: null,
        stopAreas: theatreReady,
      }),
    ).toMatchObject({ directions: [loading], stops: [loading] });
    expect(
      homeFavourites({
        favourites: [theatre],
        index,
        indexFailure: null,
        stopAreas: new Map(),
      }).stops,
    ).toMatchObject([loading]);
  });

  it("signale une erreur de chargement sans la confondre avec un favori disparu", () => {
    expect(
      homeFavourites({
        favourites: [theatre],
        index: null,
        indexFailure: "network",
        stopAreas: theatreReady,
      }).stops,
    ).toMatchObject([{ status: "error", failure: "network" }]);
    expect(
      homeFavourites({
        favourites: [metro(0)],
        index,
        indexFailure: null,
        stopAreas: new Map([["tcar-st-tarts", { status: "error", failure: "server" }]]),
      }).directions,
    ).toMatchObject([{ status: "error", failure: "server" }]);
  });

  it("rend indisponible un favori dont la zone d'arrêt n'existe plus", () => {
    const gone: StopFavourite = { kind: "stop", stopAreaId: "tcar-st-ancien", stopName: "Ancien" };
    const view = homeFavourites({
      favourites: [gone, { ...metro(0), stopAreaId: "tcar-st-ancien" }, theatre],
      index,
      indexFailure: null,
      stopAreas: new Map([...theatreReady, ["tcar-st-ancien", { status: "notFound" }]]),
    });

    expect(view.stops[0]).toEqual({
      key: "stop:tcar-st-ancien",
      favourite: gone,
      status: "unavailable",
    });
    expect(view.directions[0]?.status).toBe("unavailable");
    expect(view.stops[1]?.status).toBe("ready");
  });

  it("rend indisponible un favori de zone d'arrêt absente de l'index, même si ses départs existent", () => {
    const view = homeFavourites({
      favourites: [theatre],
      index: { ...index, stopAreas: [] },
      indexFailure: null,
      stopAreas: theatreReady,
    });

    expect(view.stops[0]?.status).toBe("unavailable");
  });

  it("rend indisponible un favori par sens dont la ligne ou le sens ne dessert plus l'arrêt", () => {
    const view = homeFavourites({
      favourites: [
        { ...metro(0), lineId: "tcar-disparue" },
        { ...metro(0), lineId: "tcar-305" },
        { ...metro(null) },
      ],
      index,
      indexFailure: null,
      stopAreas: theatreReady,
    });

    expect(view.directions.map((card) => card.status)).toEqual([
      "unavailable",
      "unavailable",
      "unavailable",
    ]);
  });

  it("distingue un sens sans passage dans les prochains jours d'un sens disparu", () => {
    const metroOnly: StopDepartures = {
      ...theatreDepartures,
      groups: theatreDepartures.groups
        .filter((group) => group.line === "tcar-90" && group.direction === 0)
        .map((group) => ({ ...group, departures: [] })),
    };
    const [card] = homeFavourites({
      favourites: [metro(0, "Technopôle")],
      index,
      indexFailure: null,
      stopAreas: new Map([["tcar-st-tarts", ready(metroOnly)]]),
    }).directions;

    expect(card).toMatchObject({ status: "ready", row: null, label: "Technopôle" });
  });
});
