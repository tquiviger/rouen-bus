import type { Route, StopArea, StopTime, Trip } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { buildStopDepartures } from "./departures.ts";
import { buildLines } from "./lines.ts";

function route(routeId: string, shortName: string, type = 3): Route {
  return {
    routeId,
    agencyId: "TCAR",
    shortName,
    longName: `Ligne ${shortName}`,
    type,
    color: "#123E8B",
    textColor: "#FFFFFF",
  };
}

function stopArea(id: string, platformIds: string[], routeIds: string[]): StopArea {
  return { id, name: id, lat: 49.44, lon: 1.09, commune: null, platformIds, routeIds };
}

function trip(
  tripId: string,
  routeId: string,
  serviceId: string,
  headsign: string,
  directionId: 0 | 1 | null = 0,
): Trip {
  return { tripId, routeId, serviceId, headsign, directionId, shapeId: null };
}

/** Horaires d'un trajet, un quai et une heure (HH:MM) par arrêt, dans l'ordre du parcours. */
function stopTimes(tripId: string, ...calls: [stopId: string, time: string][]): StopTime[] {
  return calls.map(([stopId, time], index) => {
    const [hours, minutes] = time.split(":").map(Number) as [number, number];
    const seconds = hours * 3600 + minutes * 60;
    return {
      tripId,
      stopId,
      stopSequence: index + 1,
      arrivalTime: seconds,
      departureTime: seconds,
      pickupType: 0,
      dropOffType: 0,
    };
  });
}

const ROUTES = [route("TCAR:10", "10"), route("TCAR:90", "Métro", 1)];

describe("buildStopDepartures", () => {
  it("liste les départs d'une zone d'arrêt avec ligne, sens, girouette, quai, service et trajet", async () => {
    const [tarts] = await buildStopDepartures({
      lines: buildLines(ROUTES),
      stopAreas: [
        stopArea("tcar-st-tarts", ["TCAR:TARTS1"], ["TCAR:90"]),
        stopArea("tcar-st-bouli", ["TCAR:BOULI1"], ["TCAR:90"]),
      ],
      trips: [trip("M1", "TCAR:90", "SEM", "Boulingrin ROUEN", 1)],
      stopTimes: stopTimes("M1", ["TCAR:TARTS1", "08:00"], ["TCAR:BOULI1", "08:05"]),
    });

    expect(tarts).toEqual({
      stopAreaId: "tcar-st-tarts",
      services: ["SEM"],
      groups: [
        {
          line: "tcar-90",
          direction: 1,
          headsign: "Boulingrin ROUEN",
          stopId: "TCAR:TARTS1",
          departures: [[8 * 3600, 0, "M1", 1]],
        },
      ],
    });
  });

  it("ne compte pas l'arrivée au terminus ni un passage où la montée est interdite", async () => {
    const [, bouli, gare] = await buildStopDepartures({
      lines: buildLines(ROUTES),
      stopAreas: [
        stopArea("tcar-st-tarts", ["TCAR:TARTS1"], ["TCAR:90"]),
        stopArea("tcar-st-bouli", ["TCAR:BOULI1"], ["TCAR:90"]),
        stopArea("tcar-st-gare", ["TCAR:GARE1"], ["TCAR:90", "TCAR:10"]),
      ],
      trips: [
        trip("M1", "TCAR:90", "SEM", "Boulingrin ROUEN"),
        trip("B1", "TCAR:10", "SEM", "Gare ROUEN"),
      ],
      stopTimes: [
        ...stopTimes("M1", ["TCAR:TARTS1", "08:00"], ["TCAR:BOULI1", "08:05"]),
        // Montée interdite à la Gare, terminus partiel du 10.
        ...stopTimes(
          "B1",
          ["TCAR:BOULI1", "09:00"],
          ["TCAR:GARE1", "09:05"],
          ["TCAR:TARTS1", "09:10"],
        ).map((stopTime) =>
          stopTime.stopId === "TCAR:GARE1" ? { ...stopTime, pickupType: 1 } : stopTime,
        ),
      ],
    });

    expect(bouli?.groups.map((group) => group.departures)).toEqual([[[9 * 3600, 0, "B1", 1]]]);
    expect(gare?.groups).toEqual([]);
  });

  it("écrit un fichier sans départ pour une zone d'arrêt où les lignes ne font que terminer, ou sans ligne", async () => {
    const areas = await buildStopDepartures({
      lines: buildLines(ROUTES),
      stopAreas: [
        stopArea("tcar-st-tarts", ["TCAR:TARTS1"], ["TCAR:90"]),
        stopArea("tcar-st-bouli", ["TCAR:BOULI1"], ["TCAR:90"]),
        stopArea("tcar-st-vide", ["TCAR:VIDE1"], []),
      ],
      trips: [trip("M1", "TCAR:90", "SEM", "Boulingrin ROUEN")],
      stopTimes: stopTimes("M1", ["TCAR:TARTS1", "08:00"], ["TCAR:BOULI1", "08:05"]),
    });

    expect(areas.map((area) => area.stopAreaId)).toEqual([
      "tcar-st-tarts",
      "tcar-st-bouli",
      "tcar-st-vide",
    ]);
    expect(areas[1]).toEqual({ stopAreaId: "tcar-st-bouli", services: [], groups: [] });
    expect(areas[2]).toEqual({ stopAreaId: "tcar-st-vide", services: [], groups: [] });
  });

  it("range les groupes dans l'ordre du réseau, par sens puis par girouette, et les départs par heure", async () => {
    const [tarts] = await buildStopDepartures({
      lines: buildLines(ROUTES),
      stopAreas: [
        stopArea("tcar-st-tarts", ["TCAR:TARTS1", "TCAR:TARTS2"], ["TCAR:10", "TCAR:90"]),
      ],
      trips: [
        trip("B1", "TCAR:10", "SEM", "Gare ROUEN", 0),
        trip("M3", "TCAR:90", "SAM", "Technopôle SAINT-ÉTIENNE-DU-ROUVRAY", 1),
        trip("M2", "TCAR:90", "SEM", "Georges Braque GRAND-QUEVILLY", 1),
        trip("M1", "TCAR:90", "SEM", "Boulingrin ROUEN", 0),
        trip("M4", "TCAR:90", "SAM", "Technopôle SAINT-ÉTIENNE-DU-ROUVRAY", 1),
      ],
      stopTimes: [
        ...stopTimes("B1", ["TCAR:TARTS1", "07:00"], ["TCAR:X", "07:10"]),
        ...stopTimes("M3", ["TCAR:TARTS2", "25:10"], ["TCAR:X", "25:20"]),
        ...stopTimes("M2", ["TCAR:TARTS2", "08:00"], ["TCAR:X", "08:10"]),
        ...stopTimes("M1", ["TCAR:TARTS1", "08:00"], ["TCAR:X", "08:10"]),
        ...stopTimes("M4", ["TCAR:TARTS2", "06:00"], ["TCAR:X", "06:10"]),
      ],
    });

    expect(tarts?.services).toEqual(["SAM", "SEM"]);
    expect(
      tarts?.groups.map((group) => [group.line, group.direction, group.headsign, group.departures]),
    ).toEqual([
      ["tcar-90", 0, "Boulingrin ROUEN", [[8 * 3600, 1, "M1", 1]]],
      ["tcar-90", 1, "Georges Braque GRAND-QUEVILLY", [[8 * 3600, 1, "M2", 1]]],
      [
        "tcar-90",
        1,
        "Technopôle SAINT-ÉTIENNE-DU-ROUVRAY",
        [
          [6 * 3600, 0, "M4", 1],
          [25 * 3600 + 600, 0, "M3", 1],
        ],
      ],
      ["tcar-10", 0, "Gare ROUEN", [[7 * 3600, 1, "B1", 1]]],
    ]);
  });

  it("distingue par stop_sequence les deux passages d'un trajet en boucle au même quai", async () => {
    const [tarts] = await buildStopDepartures({
      lines: buildLines(ROUTES),
      stopAreas: [stopArea("tcar-st-tarts", ["TCAR:TARTS1"], ["TCAR:10"])],
      trips: [trip("B1", "TCAR:10", "SEM", "Théâtre des Arts ROUEN")],
      stopTimes: stopTimes(
        "B1",
        ["TCAR:TARTS1", "07:00"],
        ["TCAR:X", "07:10"],
        ["TCAR:TARTS1", "07:20"],
        ["TCAR:Y", "07:30"],
      ),
    });

    expect(tarts?.groups.map((group) => group.departures)).toEqual([
      [
        [7 * 3600, 0, "B1", 1],
        [7 * 3600 + 1200, 0, "B1", 3],
      ],
    ]);
  });
});
