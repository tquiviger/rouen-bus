import { describe, expect, it } from "vitest";
import { type StopRealtime, stopRealtimeStatus } from "./stop-realtime.ts";

const GENERATED_AT = 1_796_744_300;
/** Horloge du client, volontairement décalée de celle du serveur. */
const RECEIVED_AT_MS = 5_000_000;

function response(feeds: StopRealtime["feeds"]): StopRealtime {
  return { generated_at: GENERATED_AT, status: "live", feeds, passages: [], cancelled_trips: [] };
}

const tcar: StopRealtime["feeds"][number] = {
  operator: "TCAR",
  ok: true,
  timestamp: GENERATED_AT - 10,
  age: 10,
  status: "live",
};
const taeDown: StopRealtime["feeds"][number] = {
  operator: "TAE",
  ok: false,
  timestamp: null,
  age: null,
  status: "unavailable",
};

function statusAfter(feeds: StopRealtime["feeds"], elapsedSeconds: number) {
  return stopRealtimeStatus(
    response(feeds),
    RECEIVED_AT_MS,
    RECEIVED_AT_MS + elapsedSeconds * 1000,
  );
}

describe("stopRealtimeStatus", () => {
  it("considère le temps réel indisponible sans réponse de l'API", () => {
    expect(stopRealtimeStatus(null, RECEIVED_AT_MS, RECEIVED_AT_MS)).toBe("unavailable");
  });

  it("considère le temps réel à jour quand tous les flux ont moins de 2 minutes", () => {
    expect(statusAfter([tcar], 110)).toBe("live");
  });

  it("périme une réponse gardée jusqu'à ce que ses flux dépassent 2 minutes", () => {
    expect(statusAfter([tcar], 111)).toBe("stale");
  });

  it("ne dépend pas de l'écart entre l'horloge du client et celle du serveur", () => {
    // Les horloges du client sont arbitraires ici : seul l'écart entre réception et maintenant compte.
    expect(stopRealtimeStatus(response([tcar]), 0, 0)).toBe("live");
  });

  it("ignore une horloge du client qui recule", () => {
    expect(statusAfter([tcar], -300)).toBe("live");
  });

  it("date par la génération de la réponse un flux sans horodatage", () => {
    const untimed = { ...tcar, timestamp: null, age: null };

    expect(statusAfter([untimed], 120)).toBe("live");
    expect(statusAfter([untimed], 121)).toBe("stale");
  });

  it("signale un temps réel partiel quand un seul des flux est en panne", () => {
    expect(statusAfter([tcar, taeDown], 0)).toBe("stale");
  });

  it("considère le temps réel indisponible quand tous les flux sont en panne", () => {
    expect(statusAfter([taeDown], 0)).toBe("unavailable");
  });
});
