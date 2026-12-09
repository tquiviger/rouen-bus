import type { RealtimePassage, StopRealtime } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { displayedRealtime } from "./realtimeDisplay.ts";

const RECEIVED_AT_MS = 1_000_000;
const seconds = (count: number) => RECEIVED_AT_MS + count * 1000;

const feed = (
  operator: string,
  ok: boolean,
  age: number | null,
): StopRealtime["feeds"][number] => ({
  operator,
  ok,
  timestamp: ok ? 1_796_749_895 : null,
  age,
  status: ok ? "live" : "unavailable",
});

const passage = (operator: string, tripId: string): RealtimePassage => ({
  operator,
  trip_id: tripId,
  stop_id: `${operator}:1`,
  stop_sequence: 1,
  time: 1_796_750_000,
  delay: 0,
  skipped: false,
});

const response = (feeds: StopRealtime["feeds"]): StopRealtime => ({
  generated_at: 1_796_749_923,
  status: "live",
  feeds,
  passages: [passage("TCAR", "TCAR:1"), passage("TAE", "TAE:1")],
  cancelled_trips: [
    { operator: "TCAR", trip_id: "TCAR:2", start_date: null },
    { operator: "TAE", trip_id: "TAE:2", start_date: null },
  ],
});

const received = (body: StopRealtime) => ({
  response: body,
  receivedAtMs: RECEIVED_AT_MS,
  settled: true,
});

describe("displayedRealtime", () => {
  it("attend la première réponse sans annoncer de panne", () => {
    expect(displayedRealtime({ response: null, receivedAtMs: null, settled: false }, 0)).toEqual({
      status: "pending",
      response: null,
    });
  });

  it("signale l'état hors ligne plutôt qu'une panne", () => {
    expect(
      displayedRealtime(
        { response: null, receivedAtMs: null, settled: true, offline: true },
        1_000,
      ),
    ).toEqual({ status: "offline", response: null });
  });

  it("annonce l'indisponibilité quand la première requête échoue", () => {
    expect(displayedRealtime({ response: null, receivedAtMs: null, settled: true }, 0)).toEqual({
      status: "unavailable",
      response: null,
    });
  });

  it("applique une réponse dont tous les flux ont moins de 2 minutes", () => {
    const live = response([feed("TCAR", true, 20), feed("TAE", true, 40)]);

    expect(displayedRealtime(received(live), seconds(30))).toEqual({
      status: "live",
      response: live,
    });
  });

  it("ne garde que les passages et suppressions des flux à jour", () => {
    const partial = response([feed("TCAR", true, 20), feed("TAE", false, null)]);

    expect(displayedRealtime(received(partial), seconds(1))).toEqual({
      status: "partial",
      response: {
        ...partial,
        passages: [passage("TCAR", "TCAR:1")],
        cancelled_trips: [{ operator: "TCAR", trip_id: "TCAR:2", start_date: null }],
      },
    });
  });

  it("écarte un flux qui dépasse 2 minutes en vieillissant chez le client", () => {
    const aging = response([feed("TCAR", true, 20), feed("TAE", true, 90)]);

    expect(displayedRealtime(received(aging), seconds(31)).status).toBe("partial");
    expect(displayedRealtime(received(aging), seconds(101))).toEqual({
      status: "unavailable",
      response: null,
    });
  });

  it("n'applique rien quand aucun flux ne répond", () => {
    const down = response([feed("TCAR", false, null)]);

    expect(displayedRealtime(received(down), seconds(1))).toEqual({
      status: "unavailable",
      response: null,
    });
  });
});
