import { readFileSync } from "node:fs";
import type { StopRealtime } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { createRealtimeReader } from "./realtime-reader.ts";
import { createStopRealtimeHandler, handleStopRealtimeRequest } from "./stop-realtime.ts";

const fixtures: Record<string, Uint8Array> = {
  TCAR: readFileSync(new URL("../fixtures/tcar.pb", import.meta.url)),
  TAE: readFileSync(new URL("../fixtures/tae.pb", import.meta.url)),
  TNI: readFileSync(new URL("../fixtures/tni.pb", import.meta.url)),
};

/** Horodatage d'en-tête du flux TAE enregistré. */
const TAE_FEED_TIME = 1796744225;

function fixtureFetch(failing: readonly string[] = []): typeof fetch {
  return async (input) => {
    const operator = new URL(String(input)).searchParams.get("provider") ?? "";
    const body = fixtures[operator];
    return body && !failing.includes(operator)
      ? new Response(body)
      : new Response(null, { status: 503 });
  };
}

const platforms = new Map<string, readonly string[]>([
  ["tcar-st-tarts", ["TAE:9105", "TAE:9106", "TCAR:TARTS1"]],
  ["tae-st-skipped", ["TAE:9012"]],
  ["tcar-st-tarts-tcar", ["TCAR:TARTS1"]],
]);

function request(stopAreaId: string): Request {
  return new Request(`https://rouen-bus.test/api/stops/${stopAreaId}/realtime`);
}

async function respond(
  stopAreaId: string,
  { nowSeconds = TAE_FEED_TIME, failing = [] as string[] } = {},
): Promise<Response> {
  return handleStopRealtimeRequest(request(stopAreaId), {
    reader: createRealtimeReader({ fetch: fixtureFetch(failing) }),
    platformsOf: (id) => platforms.get(id),
    now: () => nowSeconds * 1000,
  });
}

describe("handleStopRealtimeRequest", () => {
  it("répond 404 à une zone d'arrêt inconnue", async () => {
    const response = await respond("tcar-st-inconnu");

    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("public, s-maxage=300");
  });

  it("lit la zone d'arrêt dans le paramètre ajouté par le routage de Vercel", async () => {
    const response = await handleStopRealtimeRequest(
      new Request(
        "https://rouen-bus.test/api/stops/[stopAreaId]/realtime?stopAreaId=tcar-st-tarts",
      ),
      {
        reader: createRealtimeReader({ fetch: fixtureFetch() }),
        platformsOf: (id) => platforms.get(id),
        now: () => TAE_FEED_TIME * 1000,
      },
    );

    expect(response.status).toBe(200);
  });

  it("renvoie les passages des quais de la zone d'arrêt, triés par heure prévue", async () => {
    const response = await respond("tcar-st-tarts");

    expect(response.status).toBe(200);
    const body = (await response.json()) as StopRealtime;
    expect(body.generated_at).toBe(TAE_FEED_TIME);
    expect(body.passages).toEqual([
      {
        operator: "TAE",
        trip_id: "TAE:RMAR44AHB",
        stop_id: "TAE:9105",
        stop_sequence: 16,
        time: TAE_FEED_TIME + 1101,
        delay: -274,
        skipped: false,
      },
      expect.objectContaining({ trip_id: "TAE:RMAR44AHJ", time: TAE_FEED_TIME + 3771, delay: -4 }),
      expect.objectContaining({ trip_id: "TAE:RMAR44AGX", time: TAE_FEED_TIME + 4811 }),
      expect.objectContaining({ trip_id: "TAE:RMAR44AGJ", time: TAE_FEED_TIME + 5476 }),
    ]);
  });

  it("garde un passage pendant une minute après son heure prévue, puis le retire", async () => {
    const tripIds = async (nowSeconds: number) => {
      const body = (await (await respond("tcar-st-tarts", { nowSeconds })).json()) as StopRealtime;
      return body.passages.map((passage) => passage.trip_id);
    };

    expect(await tripIds(TAE_FEED_TIME + 1101 + 60)).toContain("TAE:RMAR44AHB");
    expect(await tripIds(TAE_FEED_TIME + 1101 + 61)).not.toContain("TAE:RMAR44AHB");
  });

  it("signale les quais que le trajet ne dessert pas", async () => {
    const body = (await (await respond("tae-st-skipped")).json()) as StopRealtime;

    expect(body.passages.filter((passage) => passage.skipped)).not.toHaveLength(0);
  });

  it("donne l'état, l'horodatage et l'âge des flux des exploitants de la zone d'arrêt", async () => {
    const body = (await (
      await respond("tcar-st-tarts", { nowSeconds: TAE_FEED_TIME + 120, failing: ["TAE"] })
    ).json()) as StopRealtime;

    expect(body.feeds).toEqual([
      { operator: "TCAR", ok: true, timestamp: 1796744230, age: 115, status: "live" },
      { operator: "TAE", ok: false, timestamp: null, age: null, status: "unavailable" },
    ]);
    expect(body.passages).toEqual([]);
  });

  it("donne tous les flux quand un quai ne porte pas le préfixe d'un exploitant", async () => {
    const response = await handleStopRealtimeRequest(request("sans-prefixe"), {
      reader: createRealtimeReader({ fetch: fixtureFetch() }),
      platformsOf: () => ["TCAR:TARTS1", "9105"],
      now: () => TAE_FEED_TIME * 1000,
    });
    const body = (await response.json()) as StopRealtime;

    expect(body.feeds.map((feed) => feed.operator)).toEqual(["TCAR", "TAE", "TNI"]);
  });

  it("donne tous les flux à une zone d'arrêt sans quai connu", async () => {
    const response = await handleStopRealtimeRequest(request("sans-quai"), {
      reader: createRealtimeReader({ fetch: fixtureFetch() }),
      platformsOf: () => [],
      now: () => TAE_FEED_TIME * 1000,
    });
    const body = (await response.json()) as StopRealtime;

    expect(body.feeds.map((feed) => feed.operator)).toEqual(["TCAR", "TAE", "TNI"]);
  });

  it("transmet les trajets supprimés des exploitants de la zone d'arrêt", async () => {
    const response = await handleStopRealtimeRequest(request("tcar-st-tarts-tcar"), {
      reader: {
        read: async () => [
          {
            operator: "TCAR",
            ok: true,
            timestamp: TAE_FEED_TIME,
            stopTimeUpdates: [],
            cancelledTrips: [{ tripId: "TCAR:42", startDate: "20261208" }],
          },
        ],
      },
      platformsOf: (id) => platforms.get(id),
      now: () => TAE_FEED_TIME * 1000,
    });
    const body = (await response.json()) as StopRealtime;

    expect(body.cancelled_trips).toEqual([
      { operator: "TCAR", trip_id: "TCAR:42", start_date: "20261208" },
    ]);
  });

  it.each([
    ["tous ses flux sont à jour", [], TAE_FEED_TIME, "live"],
    ["un autre exploitant est en panne", ["TNI"], TAE_FEED_TIME, "live"],
    ["l'un de ses flux est en panne", ["TAE"], TAE_FEED_TIME, "stale"],
    ["l'un de ses flux a plus de 2 minutes", [], TAE_FEED_TIME + 121, "stale"],
    ["tous ses flux sont en panne", ["TAE", "TCAR"], TAE_FEED_TIME, "unavailable"],
  ])(
    "résume l'état du temps réel de la zone d'arrêt quand %s",
    async (_case, failing, nowSeconds, status) => {
      const body = (await (
        await respond("tcar-st-tarts", { failing, nowSeconds })
      ).json()) as StopRealtime;

      expect(body.status).toBe(status);
    },
  );

  it("ne garde que 10 s au CDN une réponse dont le temps réel n'est pas à jour", async () => {
    const partial = await respond("tcar-st-tarts", { failing: ["TAE"] });
    const stale = await respond("tcar-st-tarts", { nowSeconds: TAE_FEED_TIME + 121 });
    const unrelated = await respond("tcar-st-tarts", { failing: ["TNI"] });

    expect(partial.headers.get("cache-control")).toBe("public, s-maxage=10");
    expect(stale.headers.get("cache-control")).toBe("public, s-maxage=10");
    expect(unrelated.headers.get("cache-control")).toBe(
      "public, s-maxage=20, stale-while-revalidate=40",
    );
  });

  it("marque un flux comme périmé au-delà de 2 minutes, sans retirer ses passages", async () => {
    const body = (await (
      await respond("tcar-st-tarts", { nowSeconds: TAE_FEED_TIME + 121 })
    ).json()) as StopRealtime;

    expect(body.feeds[1]).toMatchObject({ operator: "TAE", age: 121, status: "stale" });
    expect(body.passages).toHaveLength(4);
  });

  it("n'attend pas le flux d'un exploitant qui ne dessert pas la zone d'arrêt", async () => {
    const healthy = fixtureFetch();
    const response = await handleStopRealtimeRequest(request("tcar-st-tarts-tcar"), {
      reader: createRealtimeReader({
        timeoutMs: 60_000,
        fetch: (input, init) =>
          String(input).includes("provider=TNI")
            ? new Promise<Response>(() => {})
            : healthy(input, init),
      }),
      platformsOf: (id) => platforms.get(id),
      now: () => TAE_FEED_TIME * 1000,
    });
    const body = (await response.json()) as StopRealtime;

    expect(body.feeds.map((feed) => feed.operator)).toEqual(["TCAR"]);
  });

  it("traite un horodatage de flux à 0, valeur par défaut du protobuf, comme absent", async () => {
    const response = await handleStopRealtimeRequest(request("tcar-st-tarts-tcar"), {
      reader: {
        read: async () => [
          { operator: "TCAR", ok: true, timestamp: 0, stopTimeUpdates: [], cancelledTrips: [] },
        ],
      },
      platformsOf: (id) => platforms.get(id),
      now: () => TAE_FEED_TIME * 1000,
    });
    const body = (await response.json()) as StopRealtime;

    expect(body.feeds).toEqual([
      { operator: "TCAR", ok: true, timestamp: null, age: null, status: "live" },
    ]);
  });

  it("ne donne pas d'âge négatif quand le flux est en avance sur l'horloge", async () => {
    const body = (await (await respond("tcar-st-tarts")).json()) as StopRealtime;

    expect(body.feeds[0]).toMatchObject({ operator: "TCAR", age: 0, status: "live" });
  });

  it("laisse le CDN servir la réponse 20 s, puis la revalider en arrière-plan", async () => {
    const response = await respond("tcar-st-tarts");

    expect(response.headers.get("cache-control")).toBe(
      "public, s-maxage=20, stale-while-revalidate=40",
    );
    expect(response.headers.get("content-type")).toBe("application/json");
  });
});

describe("createStopRealtimeHandler", () => {
  function handler(loadPlatforms: () => Promise<ReadonlyMap<string, readonly string[]>>) {
    return createStopRealtimeHandler({
      reader: createRealtimeReader({ fetch: fixtureFetch() }),
      loadPlatforms,
      now: () => TAE_FEED_TIME * 1000,
    });
  }

  it("répond 503 sans cache quand la correspondance des quais est illisible", async () => {
    const handle = handler(async () => JSON.parse("{corrompu"));

    const response = await handle(request("tcar-st-tarts"));

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("relit la correspondance après un échec, puis la garde", async () => {
    let calls = 0;
    const handle = handler(async () => {
      calls += 1;
      if (calls === 1) throw new Error("ENOENT");
      return platforms;
    });

    await handle(request("tcar-st-tarts"));
    const retried = await handle(request("tcar-st-tarts"));
    await handle(request("tcar-st-tarts"));

    expect(retried.status).toBe(200);
    expect(calls).toBe(2);
  });
});
