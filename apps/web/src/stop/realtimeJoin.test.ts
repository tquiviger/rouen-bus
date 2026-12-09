import type { RealtimePassage, StopDepartures, StopRealtime } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { createPredictions } from "./realtimeJoin.ts";
import fixture from "./stopRealtime.fixture.json" with { type: "json" };

// Réponse réelle de la fonction temps réel pour Théâtre des Arts, le mardi 8 décembre 2026 à
// 18:12:03 (heure de Paris), et départs théoriques de l'arrêt ce jour-là.
const realtime = fixture.realtime as StopRealtime;
const theatre = fixture.departures as unknown as StopDepartures;

const passage = (override: Partial<RealtimePassage>): RealtimePassage => ({
  operator: "TCAR",
  trip_id: "TCAR:1",
  stop_id: "TCAR:TARTS1",
  stop_sequence: 14,
  time: null,
  delay: null,
  skipped: false,
  ...override,
});

/** Réponse générée le 8 décembre à 18:05, heure de Paris. */
const response = (
  passages: RealtimePassage[],
  cancelled: StopRealtime["cancelled_trips"] = [],
): Pick<StopRealtime, "generated_at" | "passages" | "cancelled_trips"> => ({
  generated_at: Date.parse("2026-12-08T17:05:00Z") / 1000,
  passages,
  cancelled_trips: cancelled,
});

/** Trajet TCAR:1 au quai TARTS1, rangs 14 (08:00 UTC) et, sur une boucle, 30 (08:40 UTC). */
const loop: Pick<StopDepartures, "groups"> = {
  groups: [
    {
      line: "tcar-90",
      direction: 0,
      headsign: "Boucle",
      stopId: "TCAR:TARTS1",
      departures: [
        [9 * 3600, 0, "TCAR:1", 14],
        [9 * 3600 + 40 * 60, 0, "TCAR:1", 30],
      ],
    },
  ],
};
const noLoop: Pick<StopDepartures, "groups"> = { groups: [] };

const departure = (scheduledAt: string, override = {}) => ({
  serviceDate: "20261208",
  tripId: "TCAR:1",
  stopId: "TCAR:TARTS1",
  stopSequence: 14,
  scheduledAt: new Date(scheduledAt),
  ...override,
});

describe("createPredictions", () => {
  it("donne l'heure prévue du passage de même trajet, quai et rang dans le trajet", () => {
    const predict = createPredictions(realtime, theatre);

    // Métro vers Boulingrin prévu à 18:11, annoncé à 18:12:31.
    expect(
      predict(departure("2026-12-08T17:11:00Z", { tripId: "TCAR:3299", stopId: "TCAR:TARTS1" })),
    ).toEqual({ realtimeAt: new Date("2026-12-08T17:12:31Z") });
  });

  it("ne prédit rien pour un autre quai ou un autre rang du même trajet", () => {
    const predict = createPredictions(realtime, theatre);

    expect(
      predict(departure("2026-12-08T17:11:00Z", { tripId: "TCAR:3299", stopId: "TCAR:TARTS0" })),
    ).toBeNull();
    expect(
      predict(departure("2026-12-08T17:11:00Z", { tripId: "TCAR:3299", stopSequence: 15 })),
    ).toBeNull();
  });

  it("rattache un passage sans rang au trajet et au quai", () => {
    const predict = createPredictions(
      response([passage({ stop_sequence: null, time: Date.parse("2026-12-08T17:13:00Z") / 1000 })]),
      noLoop,
    );

    expect(predict(departure("2026-12-08T17:11:00Z"))).toEqual({
      realtimeAt: new Date("2026-12-08T17:13:00Z"),
    });
  });

  it("donne un passage sans rang au seul passage de la boucle le plus proche de l'heure prévue", () => {
    const predict = createPredictions(
      response([passage({ stop_sequence: null, time: Date.parse("2026-12-08T08:42:00Z") / 1000 })]),
      loop,
    );

    expect(predict(departure("2026-12-08T08:00:00Z"))).toBeNull();
    expect(predict(departure("2026-12-08T08:40:00Z", { stopSequence: 30 }))).toEqual({
      realtimeAt: new Date("2026-12-08T08:42:00Z"),
    });
  });

  it("ignore la journée de service d'un autre jour pour un même trajet", () => {
    const predict = createPredictions(
      response([passage({ time: Date.parse("2026-12-08T17:13:00Z") / 1000 })]),
      noLoop,
    );

    expect(predict(departure("2026-12-09T17:11:00Z", { serviceDate: "20261209" }))).toBeNull();
    expect(predict(departure("2026-12-07T17:11:00Z", { serviceDate: "20261207" }))).toBeNull();
  });

  it("ajoute le retard à l'horaire quand le flux ne donne pas d'heure", () => {
    const predict = createPredictions(response([passage({ delay: 150 })]), noLoop);

    expect(predict(departure("2026-12-08T17:11:00Z"))).toEqual({
      realtimeAt: new Date("2026-12-08T17:13:30Z"),
    });
  });

  it("ne prédit rien sans heure ni retard", () => {
    const predict = createPredictions(response([passage({})]), noLoop);

    expect(predict(departure("2026-12-08T17:11:00Z"))).toBeNull();
  });

  it("supprime le passage à un quai que le trajet ne dessert pas", () => {
    const predict = createPredictions(response([passage({ skipped: true })]), noLoop);

    expect(predict(departure("2026-12-08T17:11:00Z"))).toEqual({ cancelled: true });
    // Sans heure, le passage vaut pour la journée de la réponse, pas pour le lendemain.
    expect(predict(departure("2026-12-09T17:11:00Z", { serviceDate: "20261209" }))).toBeNull();
  });

  it("supprime tous les passages d'un trajet supprimé, pour sa journée de service", () => {
    const predict = createPredictions(
      response([], [{ operator: "TCAR", trip_id: "TCAR:1", start_date: "20261209" }]),
      noLoop,
    );

    expect(predict(departure("2026-12-09T17:11:00Z", { serviceDate: "20261209" }))).toEqual({
      cancelled: true,
    });
    expect(predict(departure("2026-12-08T17:11:00Z"))).toBeNull();
  });

  it("rattache un trajet supprimé sans date à la journée de la réponse", () => {
    const predict = createPredictions(
      response([], [{ operator: "TCAR", trip_id: "TCAR:1", start_date: null }]),
      noLoop,
    );

    expect(predict(departure("2026-12-08T17:11:00Z"))).toEqual({ cancelled: true });
    expect(predict(departure("2026-12-09T17:11:00Z", { serviceDate: "20261209" }))).toBeNull();
  });
});
