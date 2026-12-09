import type { StopRealtime } from "@rouen-bus/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRealtimePoller,
  fetchStopRealtime,
  type ServedRealtime,
  startTicker,
  type Visibility,
} from "./livePolling.ts";
import type { RealtimeSnapshot } from "./realtimeDisplay.ts";

/** Visibilité de l'onglet, pilotée par le test. */
function fakeVisibility(hidden = false) {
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

const response = (generatedAt: number): StopRealtime => ({
  generated_at: generatedAt,
  status: "live",
  feeds: [{ operator: "TCAR", ok: true, timestamp: generatedAt, age: 0, status: "live" }],
  passages: [],
  cancelled_trips: [],
});

/** Réponse servie par le CDN, en cache depuis `ageSeconds`. */
const served = (generatedAt: number, ageSeconds = 0): ServedRealtime => ({
  response: response(generatedAt),
  ageSeconds,
});

/** Requête dont le test choisit l'issue. */
function deferred() {
  let resolve!: (value: ServedRealtime) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<ServedRealtime>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("startTicker", () => {
  it("bat tout de suite, puis toutes les 30 s", () => {
    const onTick = vi.fn();
    const stop = startTicker(30_000, fakeVisibility().visibility, onTick);

    expect(onTick).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(29_999);
    expect(onTick).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(onTick).toHaveBeenCalledTimes(2);
    stop();
    vi.advanceTimersByTime(60_000);
    expect(onTick).toHaveBeenCalledTimes(2);
  });

  it("s'arrête pendant que l'onglet est masqué et bat dès son retour", () => {
    const onTick = vi.fn();
    const tab = fakeVisibility();
    startTicker(30_000, tab.visibility, onTick);

    tab.set(true);
    vi.advanceTimersByTime(120_000);
    expect(onTick).toHaveBeenCalledTimes(1);
    tab.set(false);
    expect(onTick).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(30_000);
    expect(onTick).toHaveBeenCalledTimes(3);
  });

  it("attend que l'onglet soit visible pour battre", () => {
    const onTick = vi.fn();
    const tab = fakeVisibility(true);
    startTicker(30_000, tab.visibility, onTick);

    expect(onTick).not.toHaveBeenCalled();
    tab.set(false);
    expect(onTick).toHaveBeenCalledTimes(1);
  });
});

describe("createRealtimePoller", () => {
  it("publie la réponse reçue et son heure de réception", async () => {
    const snapshots: RealtimeSnapshot[] = [];
    const poller = createRealtimePoller(
      async () => served(100),
      (snapshot) => snapshots.push(snapshot),
      () => 5_000,
    );

    poller.refresh();
    await vi.runAllTimersAsync();

    expect(snapshots).toEqual([{ response: response(100), receivedAtMs: 5_000, settled: true }]);
  });

  it("date la réponse de sa génération, en retirant son âge dans le cache du CDN", async () => {
    const snapshots: RealtimeSnapshot[] = [];
    const poller = createRealtimePoller(
      async () => served(100, 15),
      (snapshot) => snapshots.push(snapshot),
      () => 50_000,
    );

    poller.refresh();
    await vi.runAllTimersAsync();

    expect(snapshots[0]?.receivedAtMs).toBe(35_000);
  });

  it("garde la dernière réponse quand un rafraîchissement échoue", async () => {
    const snapshots: RealtimeSnapshot[] = [];
    const load = vi
      .fn<() => Promise<ServedRealtime>>()
      .mockResolvedValueOnce(served(100))
      .mockRejectedValueOnce(new Error("HTTP 503"));
    const poller = createRealtimePoller(
      load,
      (snapshot) => snapshots.push(snapshot),
      () => 5_000,
    );

    poller.refresh();
    await vi.runAllTimersAsync();
    poller.refresh();
    await vi.runAllTimersAsync();

    expect(snapshots.at(-1)).toEqual({
      response: response(100),
      receivedAtMs: 5_000,
      settled: true,
    });
  });

  it("annule la requête en cours à chaque rafraîchissement et ignore sa réponse", async () => {
    const requests: { signal: AbortSignal; result: ReturnType<typeof deferred> }[] = [];
    const snapshots: RealtimeSnapshot[] = [];
    const poller = createRealtimePoller(
      (signal) => {
        const result = deferred();
        requests.push({ signal, result });
        return result.promise;
      },
      (snapshot) => snapshots.push(snapshot),
      () => 5_000,
    );

    poller.refresh();
    poller.refresh();
    requests[0]?.result.resolve(served(1));
    requests[1]?.result.resolve(served(2));
    await vi.runAllTimersAsync();

    expect(requests[0]?.signal.aborted).toBe(true);
    expect(snapshots.map((snapshot) => snapshot.response?.generated_at)).toEqual([2]);
  });

  it("annule la requête en cours à l'arrêt et ne publie plus rien", async () => {
    const request = deferred();
    let signal: AbortSignal | undefined;
    const onChange = vi.fn();
    const poller = createRealtimePoller((received) => {
      signal = received;
      return request.promise;
    }, onChange);

    poller.refresh();
    poller.stop();
    request.resolve(served(1));
    await vi.runAllTimersAsync();

    expect(signal?.aborted).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  describe("hors ligne", () => {
    /** État hors ligne piloté par le test. */
    function fakeConnectivity(offline: boolean) {
      const listeners = new Set<() => void>();
      return {
        connectivity: {
          isOffline: () => offline,
          subscribe(listener: () => void) {
            listeners.add(listener);
            return () => listeners.delete(listener);
          },
        },
        set(next: boolean) {
          offline = next;
          for (const listener of listeners) listener();
        },
        listeners,
      };
    }

    const OFFLINE: RealtimeSnapshot = {
      response: null,
      receivedAtMs: null,
      settled: true,
      offline: true,
    };
    const visible = () => fakeVisibility(false).visibility;

    it("ne sonde pas le temps réel tant que l'app est hors ligne", async () => {
      const load = vi.fn(async () => served(1));
      const poller = createRealtimePoller(
        load,
        vi.fn(),
        Date.now,
        fakeConnectivity(true).connectivity,
      );

      poller.refresh();
      await vi.runAllTimersAsync();

      expect(load).not.toHaveBeenCalled();
    });

    it("oublie le temps réel en passant hors ligne, sans signaler de panne", async () => {
      const fake = fakeConnectivity(false);
      const snapshots: RealtimeSnapshot[] = [];
      const poller = createRealtimePoller(
        async () => served(1),
        (snapshot) => snapshots.push(snapshot),
        () => 5_000,
        fake.connectivity,
        visible(),
      );
      poller.refresh();
      await vi.runAllTimersAsync();

      fake.set(true);
      poller.refresh();
      await vi.runAllTimersAsync();

      expect(snapshots).toEqual([
        { response: response(1), receivedAtMs: 5_000, settled: true },
        OFFLINE,
      ]);
    });

    it("signale l'état hors ligne quand il survient pendant la première requête", async () => {
      const fake = fakeConnectivity(false);
      const request = deferred();
      let signal: AbortSignal | undefined;
      const onChange = vi.fn();
      const poller = createRealtimePoller(
        (received) => {
          signal = received;
          return request.promise;
        },
        onChange,
        Date.now,
        fake.connectivity,
        visible(),
      );
      poller.refresh();

      fake.set(true);
      request.resolve(served(1));
      await vi.runAllTimersAsync();

      expect(signal?.aborted).toBe(true);
      expect(onChange.mock.calls).toEqual([[OFFLINE]]);
    });

    it("reprend le sondage dès le retour du réseau", async () => {
      const fake = fakeConnectivity(true);
      const load = vi.fn(async () => served(1));
      createRealtimePoller(load, vi.fn(), Date.now, fake.connectivity, visible());

      fake.set(false);
      await vi.runAllTimersAsync();

      expect(load).toHaveBeenCalledTimes(1);
    });

    it("signale une panne, et non plus l'état hors ligne, si la reprise échoue", async () => {
      const fake = fakeConnectivity(true);
      const onChange = vi.fn();
      const poller = createRealtimePoller(
        () => Promise.reject(new Error("HTTP 503")),
        onChange,
        Date.now,
        fake.connectivity,
        visible(),
      );
      poller.refresh();

      fake.set(false);
      await vi.runAllTimersAsync();

      expect(onChange).toHaveBeenLastCalledWith({
        response: null,
        receivedAtMs: null,
        settled: true,
      });
    });

    it("attend que l'onglet soit visible pour reprendre au retour du réseau", async () => {
      const fake = fakeConnectivity(true);
      const load = vi.fn(async () => served(1));
      createRealtimePoller(
        load,
        vi.fn(),
        Date.now,
        fake.connectivity,
        fakeVisibility(true).visibility,
      );

      fake.set(false);
      await vi.runAllTimersAsync();

      expect(load).not.toHaveBeenCalled();
    });

    it("se désabonne de l'état hors ligne à l'arrêt", () => {
      const fake = fakeConnectivity(false);
      const poller = createRealtimePoller(
        async () => served(1),
        vi.fn(),
        Date.now,
        fake.connectivity,
        visible(),
      );

      poller.stop();

      expect(fake.listeners.size).toBe(0);
    });
  });
});

describe("fetchStopRealtime", () => {
  const signal = new AbortController().signal;
  const fetchReturning = (body: string, init?: ResponseInit) => async () =>
    new Response(body, init);

  it("lit la réponse de la fonction temps réel", async () => {
    const fetchData = vi.fn(fetchReturning(JSON.stringify(response(100))));

    await expect(fetchStopRealtime("tcar-st-tarts", signal, fetchData)).resolves.toEqual(
      served(100, 0),
    );
    expect(fetchData).toHaveBeenCalledWith("/api/stops/tcar-st-tarts/realtime", { signal });
  });

  it("lit l'âge de la réponse dans le cache du CDN", async () => {
    const fetchData = fetchReturning(JSON.stringify(response(100)), { headers: { Age: "15" } });

    await expect(fetchStopRealtime("tcar-st-tarts", signal, fetchData)).resolves.toEqual(
      served(100, 15),
    );
  });

  it("échoue sur une erreur HTTP", async () => {
    await expect(
      fetchStopRealtime("tcar-st-tarts", signal, fetchReturning("{}", { status: 503 })),
    ).rejects.toThrow("HTTP 503");
  });

  it("échoue sur une page HTML, servie par le serveur de développement à la place de l'API", async () => {
    await expect(
      fetchStopRealtime("tcar-st-tarts", signal, fetchReturning("<!doctype html><html></html>")),
    ).rejects.toThrow();
  });

  it("échoue sur un JSON qui n'a pas la forme attendue", async () => {
    await expect(
      fetchStopRealtime("tcar-st-tarts", signal, fetchReturning('{"error":"?"}')),
    ).rejects.toThrow();
  });
});
