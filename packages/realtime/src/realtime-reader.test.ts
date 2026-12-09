import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { createRealtimeReader } from "./realtime-reader.ts";

function fixture(name: string): Uint8Array {
  return readFileSync(new URL(`../fixtures/${name}.pb`, import.meta.url));
}

const fixtures: Record<string, Uint8Array> = {
  TCAR: fixture("tcar"),
  TAE: fixture("tae"),
  TNI: fixture("tni"),
};

function provider(input: string | URL | Request): string {
  return new URL(input instanceof Request ? input.url : input).searchParams.get("provider") ?? "";
}

function fixtureFetch(calls: string[] = []): typeof fetch {
  return async (input) => {
    calls.push(provider(input));
    const body = fixtures[provider(input)];
    return body ? new Response(body) : new Response(null, { status: 404 });
  };
}

describe("createRealtimeReader", () => {
  it("lit les trois flux et renvoie un résultat par exploitant", async () => {
    const reader = createRealtimeReader({ fetch: fixtureFetch() });

    const results = await reader.read();

    expect(
      results.map((result) => ({
        operator: result.operator,
        timestamp: result.ok ? result.timestamp : null,
        updates: result.ok ? result.stopTimeUpdates.length : null,
      })),
    ).toEqual([
      { operator: "TCAR", timestamp: 1796744230, updates: 281 },
      { operator: "TAE", timestamp: 1796744225, updates: 271 },
      { operator: "TNI", timestamp: 1796744230, updates: 36 },
    ]);
  });

  it.each([
    ["une erreur réseau", () => Promise.reject(new TypeError("fetch failed")), "fetch failed"],
    ["une réponse HTTP 503", () => Promise.resolve(new Response(null, { status: 503 })), "503"],
    [
      "un contenu qui n'est pas du protobuf",
      () => Promise.resolve(new Response("<html>maintenance</html>")),
      "",
    ],
  ])("sert les deux autres flux quand TAE renvoie %s", async (_case, failure, message) => {
    const healthy = fixtureFetch();
    const reader = createRealtimeReader({
      fetch: (input, init) => (provider(input) === "TAE" ? failure() : healthy(input, init)),
    });

    const [tcar, tae, tni] = await reader.read();

    expect(tcar?.ok).toBe(true);
    expect(tni?.ok).toBe(true);
    expect(tae).toEqual({ operator: "TAE", ok: false, error: expect.stringContaining(message) });
  });

  it("abandonne un flux qui dépasse le délai maximal sans bloquer les autres", async () => {
    const healthy = fixtureFetch();
    const reader = createRealtimeReader({
      timeoutMs: 10,
      fetch: (input, init) =>
        provider(input) === "TCAR"
          ? new Promise((_resolve, reject) => {
              init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
            })
          : healthy(input, init),
    });

    const [tcar, tae, tni] = await reader.read();

    expect(tcar).toMatchObject({ operator: "TCAR", ok: false });
    expect(tae?.ok).toBe(true);
    expect(tni?.ok).toBe(true);
  });

  it("abandonne un flux bloqué même si son téléchargement ignore l'annulation", async () => {
    const healthy = fixtureFetch();
    const reader = createRealtimeReader({
      timeoutMs: 10,
      fetch: (input, init) =>
        provider(input) === "TNI" ? new Promise<Response>(() => {}) : healthy(input, init),
    });

    const [tcar, tae, tni] = await reader.read();

    expect(tni).toEqual({ operator: "TNI", ok: false, error: expect.stringContaining("10 ms") });
    expect(tcar?.ok).toBe(true);
    expect(tae?.ok).toBe(true);
  });

  it("abandonne un flux dont le corps n'arrive jamais", async () => {
    const reader = createRealtimeReader({
      timeoutMs: 10,
      fetch: async () => new Response(new ReadableStream({ start() {} })),
    });

    const results = await reader.read();

    expect(results.every((result) => !result.ok)).toBe(true);
  });

  it("limite chaque flux à 3 s par défaut", async () => {
    vi.useFakeTimers();
    try {
      const reader = createRealtimeReader({ fetch: () => new Promise<Response>(() => {}) });

      const pending = reader.read();
      await vi.advanceTimersByTimeAsync(2_999);
      let settled = false;
      void pending.then(() => {
        settled = true;
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);

      expect((await pending).map((result) => result.ok)).toEqual([false, false, false]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("garde les flux en cache 20 s", async () => {
    const calls: string[] = [];
    let now = 1_000_000;
    const reader = createRealtimeReader({ fetch: fixtureFetch(calls), now: () => now });

    const [first] = await reader.read();
    now += 19_999;
    expect((await reader.read())[0]).toBe(first);
    expect(calls).toHaveLength(3);

    now += 1;
    expect((await reader.read())[0]).not.toBe(first);
    expect(calls).toHaveLength(6);
  });

  it("ne garde un flux en échec que 5 s après l'échec, pour voir vite son retour", async () => {
    let failures = 0;
    const healthy = fixtureFetch();
    let now = 0;
    const reader = createRealtimeReader({
      now: () => now,
      fetch: (input, init) => {
        if (provider(input) !== "TNI") return healthy(input, init);
        failures += 1;
        return Promise.resolve(new Response(null, { status: 502 }));
      },
    });

    await reader.read();
    now += 4_999;
    await reader.read();
    expect(failures).toBe(1);

    now += 1;
    await reader.read();
    expect(failures).toBe(2);
  });

  it("compte les 5 s d'un flux en échec à partir de la fin du délai dépassé", async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      const reader = createRealtimeReader({
        now: Date.now,
        fetch: () => {
          calls += 1;
          return new Promise<Response>(() => {});
        },
      });

      const pending = reader.read(["TNI"]);
      await vi.advanceTimersByTimeAsync(3_000);
      await pending;
      await vi.advanceTimersByTimeAsync(4_999);
      void reader.read(["TNI"]);

      expect(calls).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ne lit que les flux demandés, sans attendre les autres", async () => {
    const calls: string[] = [];
    const healthy = fixtureFetch(calls);
    const reader = createRealtimeReader({
      timeoutMs: 60_000,
      fetch: (input, init) =>
        provider(input) === "TNI" ? new Promise<Response>(() => {}) : healthy(input, init),
    });

    const results = await reader.read(["TCAR", "TAE"]);

    expect(results.map((result) => result.operator)).toEqual(["TCAR", "TAE"]);
    expect(calls).toEqual(["TCAR", "TAE"]);
  });

  it("renvoie des résultats en lecture seule, pour qu'un tri ne corrompe pas le cache", async () => {
    const reader = createRealtimeReader({ fetch: fixtureFetch() });

    const results = await reader.read();
    const tcar = results[0];

    // Vérifié par pnpm typecheck : un tri sur place ne compile pas.
    // @ts-expect-error results est en lecture seule
    expect(() => results.sort).not.toThrow();
    if (tcar?.ok) {
      // @ts-expect-error stopTimeUpdates est en lecture seule
      expect(() => tcar.stopTimeUpdates.sort).not.toThrow();
    }
  });

  it("partage une lecture en cours entre les appels simultanés", async () => {
    const calls: string[] = [];
    const reader = createRealtimeReader({ fetch: fixtureFetch(calls) });

    const [a, b] = await Promise.all([reader.read(), reader.read()]);

    expect(a[0]).toBe(b[0]);
    expect(calls).toHaveLength(3);
  });

  it("lance les trois téléchargements sans attendre la fin du premier", async () => {
    const started: string[] = [];
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const reader = createRealtimeReader({
      fetch: async (input) => {
        started.push(provider(input));
        await gate;
        return new Response(fixtures[provider(input)]);
      },
    });

    const pending = reader.read();
    await Promise.resolve();
    expect(started).toEqual(["TCAR", "TAE", "TNI"]);
    release();
    await pending;
  });
});
