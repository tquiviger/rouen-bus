import type { LineVehicles } from "@rouen-bus/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Visibility } from "../stop/livePolling.ts";
import metroVehicles from "./metroVehicles.fixture.json" with { type: "json" };
import type { VehicleDisplay } from "./vehicleDisplay.ts";
import {
  fetchLineVehicles,
  keepUnchangedVehicles,
  pollLineVehicles,
  VEHICLES_INTERVAL_MS,
} from "./vehiclePolling.ts";

const metro = metroVehicles as LineVehicles;
const uncovered: LineVehicles = {
  generated_at: metro.generated_at,
  covered: false,
  status: "unavailable",
  feed: null,
  vehicles: [],
};

function fakeVisibility() {
  let hidden = false;
  const listeners = new Set<() => void>();
  const visibility: Visibility = {
    isHidden: () => hidden,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    visibility,
    set(next: boolean) {
      hidden = next;
      for (const listener of listeners) listener();
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("pollLineVehicles", () => {
  it("interroge toutes les 30 s, onglet visible seulement", async () => {
    const tab = fakeVisibility();
    const load = vi.fn(async () => ({ response: metro, ageSeconds: 0 }));
    const stop = pollLineVehicles({ load, visibility: tab.visibility, onChange: () => {} });
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(VEHICLES_INTERVAL_MS);
    expect(load).toHaveBeenCalledTimes(2);
    tab.set(true);
    await vi.advanceTimersByTimeAsync(VEHICLES_INTERVAL_MS * 3);
    expect(load).toHaveBeenCalledTimes(2);
    tab.set(false);
    expect(load).toHaveBeenCalledTimes(3);
    stop();
    await vi.advanceTimersByTimeAsync(VEHICLES_INTERVAL_MS * 3);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("ne demande qu'une fois une ligne sans flux", async () => {
    const tab = fakeVisibility();
    const load = vi.fn(async () => ({ response: uncovered, ageSeconds: 0 }));
    const onChange = vi.fn();
    pollLineVehicles({ load, visibility: tab.visibility, onChange });
    await vi.advanceTimersByTimeAsync(VEHICLES_INTERVAL_MS * 3);
    tab.set(true);
    tab.set(false);
    expect(load).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ response: uncovered }),
      expect.any(Number),
    );
  });

  it("annule la requête en cours à l'arrêt, sans publier sa réponse", async () => {
    let signal: AbortSignal | undefined;
    const onChange = vi.fn();
    const stop = pollLineVehicles({
      load: (received) => {
        signal = received;
        return new Promise(() => {});
      },
      visibility: fakeVisibility().visibility,
      onChange,
    });
    onChange.mockClear();
    stop();
    expect(signal?.aborted).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("date la réponse de son âge en cache", async () => {
    const onChange = vi.fn();
    pollLineVehicles({
      load: async () => ({ response: metro, ageSeconds: 15 }),
      visibility: fakeVisibility().visibility,
      onChange,
      nowMs: () => 100_000,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(onChange).toHaveBeenLastCalledWith(
      { response: metro, receivedAtMs: 85_000, settled: true },
      100_000,
    );
  });
});

describe("keepUnchangedVehicles", () => {
  const display = (bearing: number, timestamp = 1000, clockOffsetMs = 0): VehicleDisplay => ({
    state: "shown",
    summary: { status: "1 véhicule en circulation dans ce sens.", age: "" },
    followed: [],
    vehicles: {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {
            id: "V1",
            heading: true,
            bearing,
            dimmed: false,
            direction: 0,
            timestamp,
            clockOffsetMs,
          },
          geometry: { type: "Point", coordinates: [1.05, 49.4] },
        },
      ],
    },
  });

  it("garde la collection précédente quand les véhicules n'ont pas changé", () => {
    const previous = display(90);
    expect(keepUnchangedVehicles(previous, display(90)).vehicles).toBe(previous.vehicles);
  });

  it("ignore l'écart d'horloge d'une réponse à l'autre, qui varie avec le réseau", () => {
    const previous = display(90, 1000, 0);
    expect(keepUnchangedVehicles(previous, display(90, 1000, 230)).vehicles).toBe(
      previous.vehicles,
    );
  });

  it("prend la nouvelle collection pour un nouveau relevé au même endroit", () => {
    const next = display(90, 1030);
    expect(keepUnchangedVehicles(display(90, 1000), next).vehicles).toBe(next.vehicles);
  });

  it("prend la nouvelle collection dès qu'un véhicule change", () => {
    const next = display(180);
    expect(keepUnchangedVehicles(display(90), next).vehicles).toBe(next.vehicles);
    expect(keepUnchangedVehicles(null, next)).toBe(next);
  });

  it("prend la nouvelle collection quand l'attente d'un véhicule suivi change", () => {
    const withWait = (wait: string): VehicleDisplay => {
      const base = display(90);
      const [feature] = base.vehicles.features;
      if (!feature) throw new Error("fixture");
      return {
        ...base,
        vehicles: {
          type: "FeatureCollection",
          features: [{ ...feature, properties: { ...feature.properties, wait } }],
        },
      };
    };
    const next = withWait("2 min");
    expect(keepUnchangedVehicles(withWait("3 min"), next).vehicles).toBe(next.vehicles);
  });

  it("garde le résumé précédent tant que ses textes sont les mêmes", () => {
    const withSentences = (followed: string[]): VehicleDisplay => ({
      ...display(90),
      summary: { status: "", age: "Dernier relevé il y a 40 s.", followed },
    });
    const previous = withSentences(["3 min, vers Boulingrin"]);
    expect(keepUnchangedVehicles(previous, withSentences(["3 min, vers Boulingrin"])).summary).toBe(
      previous.summary,
    );
    const next = withSentences(["2 min, vers Boulingrin"]);
    expect(keepUnchangedVehicles(previous, next).summary).toBe(next.summary);
    // Carte de la page ligne : pas de phrase par passage.
    const line = display(90);
    expect(keepUnchangedVehicles(line, display(180)).summary).toBe(line.summary);
  });
});

describe("fetchLineVehicles", () => {
  const signal = new AbortController().signal;

  it("lit la réponse de la fonction et l'en-tête Age", async () => {
    const urls: string[] = [];
    const served = await fetchLineVehicles("tcar-90", signal, async (url) => {
      urls.push(url);
      return Response.json(metro, { headers: { Age: "12" } });
    });
    expect(urls).toEqual(["/api/lines/tcar-90/vehicles"]);
    expect(served).toEqual({ response: metro, ageSeconds: 12 });
  });

  it("rejette une erreur HTTP ou une réponse qui n'est pas celle de la fonction", async () => {
    await expect(
      fetchLineVehicles("tcar-90", signal, async () => new Response(null, { status: 503 })),
    ).rejects.toThrow("HTTP 503");
    await expect(
      fetchLineVehicles("tcar-90", signal, async () => Response.json({ hello: "world" })),
    ).rejects.toThrow("réponse inattendue");
  });
});
