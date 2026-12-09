import { readFileSync } from "node:fs";
import type { LineRoutes, LineVehicles } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import type { DecodedVehicleFeed, VehiclePosition } from "./decode-vehicle-positions.ts";
import {
  createLineVehiclesHandler,
  handleLineVehiclesRequest,
  parseLineRoutes,
  parseStopPlatforms,
} from "./line-vehicles.ts";
import { createVehicleReader, type VehicleReader } from "./vehicle-reader.ts";

const fixtures: Record<string, Uint8Array> = {
  TCAR: readFileSync(new URL("../fixtures/tcar-vehicles.pb", import.meta.url)),
  TNI: readFileSync(new URL("../fixtures/tni-vehicles.pb", import.meta.url)),
};

/** Horodatage d'en-tête du flux TCAR enregistré. */
const TCAR_FEED_TIME = 1796755870;

function fixtureFetch(calls: string[] = [], failing: readonly string[] = []): typeof fetch {
  return async (input) => {
    const operator = new URL(String(input)).searchParams.get("provider") ?? "";
    calls.push(operator);
    const body = fixtures[operator];
    return body && !failing.includes(operator)
      ? new Response(body)
      : new Response(null, { status: 503 });
  };
}

const lineRoutes = new Map<string, LineRoutes>([
  ["tcar-90", { operator: "TCAR", routeIds: ["TCAR:90"] }],
  ["tcar-04", { operator: "TCAR", routeIds: ["TCAR:04"] }],
  ["tni-330", { operator: "TNI", routeIds: ["TNI:330"] }],
  ["tae-f9", { operator: "TAE", routeIds: ["TAE:F9"] }],
]);

/** Extrait de stop-platforms.json : les autres quais du flux y sont inconnus. */
const platforms = new Map<string, readonly string[]>([
  ["tcar-st-hfrev", ["TCAR:HFREV"]],
  ["tcar-st-ribou", ["TCAR:RIBOU0", "TCAR:RIBOU3"]],
]);
const stopAreaOfPlatform = (stopId: string) =>
  [...platforms].find(([, platformIds]) => platformIds.includes(stopId))?.[0];

async function respond(
  lineId: string,
  {
    nowSeconds = TCAR_FEED_TIME,
    failing = [] as string[],
    calls = [] as string[],
    url = `https://rouen-bus.test/api/lines/${lineId}/vehicles`,
  } = {},
): Promise<Response> {
  return handleLineVehiclesRequest(new Request(url), {
    reader: createVehicleReader({ fetch: fixtureFetch(calls, failing) }),
    lineRoutesOf: (id) => lineRoutes.get(id),
    stopAreaOfPlatform,
    now: () => nowSeconds * 1000,
  });
}

function vehicle(overrides: Partial<VehiclePosition> = {}): VehiclePosition {
  return {
    vehicleId: "V1",
    tripId: "TCAR:1",
    routeId: "TCAR:90",
    directionId: 0,
    lat: 49.4,
    lon: 1.1,
    bearing: 90,
    timestamp: TCAR_FEED_TIME,
    stopId: "TCAR:HFREV",
    currentStopSequence: 4,
    currentStatus: "IN_TRANSIT_TO",
    ...overrides,
  };
}

/** Lecteur dont le flux TCAR est donné tel quel, pour les cas absents des relevés réels. */
async function respondWithFeed(
  feed: DecodedVehicleFeed,
  url = "https://rouen-bus.test/api/lines/tcar-90/vehicles",
): Promise<Response> {
  const reader: VehicleReader = {
    read: async () => [{ operator: "TCAR", ok: true, ...feed }],
  };
  return handleLineVehiclesRequest(new Request(url), {
    reader,
    lineRoutesOf: (id) => lineRoutes.get(id),
    stopAreaOfPlatform,
    now: () => TCAR_FEED_TIME * 1000,
  });
}

describe("handleLineVehiclesRequest", () => {
  it("signale un flux périmé quand des véhicules n'ont pas de route_id", async () => {
    const response = await respondWithFeed({
      timestamp: TCAR_FEED_TIME,
      vehicles: [vehicle(), vehicle({ vehicleId: "V2", routeId: "" })],
    });

    expect(response.headers.get("cache-control")).toBe("public, s-maxage=10");
    const body = (await response.json()) as LineVehicles;
    expect(body.status).toBe("stale");
    expect(body.vehicles.map((v) => v.vehicle_id)).toEqual(["V1"]);
  });

  it("ne dit pas à jour un flux sans horodatage d'en-tête", async () => {
    const response = await respondWithFeed({ timestamp: null, vehicles: [vehicle()] });

    expect(response.headers.get("cache-control")).toBe("public, s-maxage=10");
    expect(await response.json()).toMatchObject({ status: "stale", feed: { age: null } });
  });

  it("ramène à l'heure du serveur une position datée du futur", async () => {
    const response = await respondWithFeed({
      timestamp: TCAR_FEED_TIME,
      vehicles: [vehicle({ timestamp: TCAR_FEED_TIME + 600 })],
    });

    const body = (await response.json()) as LineVehicles;
    expect(body.vehicles[0]?.timestamp).toBe(TCAR_FEED_TIME);
  });

  it("préfère la ligne du chemin au paramètre de requête", async () => {
    const response = await respondWithFeed(
      { timestamp: TCAR_FEED_TIME, vehicles: [] },
      "https://rouen-bus.test/api/lines/tcar-inconnue/vehicles?lineId=tcar-90",
    );

    expect(response.status).toBe(404);
  });

  it("renvoie les véhicules de la ligne seule, sans les positions de plus de 2 min", async () => {
    const response = await respond("tcar-90");

    expect(response.status).toBe(200);
    const body = (await response.json()) as LineVehicles;
    expect(body).toMatchObject({
      generated_at: TCAR_FEED_TIME,
      covered: true,
      status: "live",
      feed: { operator: "TCAR", ok: true, timestamp: TCAR_FEED_TIME, age: 0 },
    });
    // 22 rames du Métro dans le flux, dont 2 relevées il y a 159 s et 714 s.
    expect(body.vehicles).toHaveLength(20);
    expect(body.vehicles.map((vehicle) => vehicle.vehicle_id)).not.toContain(
      "TCAR:Vehicle::847:LOC",
    );
    expect(body.vehicles.every((vehicle) => TCAR_FEED_TIME - vehicle.timestamp <= 120)).toBe(true);
  });

  it("arrondit les coordonnées à 5 décimales et donne le sens et le cap", async () => {
    const body = (await (await respond("tcar-04")).json()) as LineVehicles;

    expect(body.vehicles[0]).toEqual({
      vehicle_id: "TCAR:Vehicle::5212:LOC",
      trip_id: "TCAR:10065",
      direction_id: 1,
      lat: 49.44943,
      lon: 1.0476,
      bearing: 144,
      timestamp: 1796755866,
      current_stop: { stop_area_id: "tcar-st-hfrev", status: "IN_TRANSIT_TO" },
    });
  });

  it("donne la zone d'arrêt courante de chaque véhicule, null pour un quai inconnu", async () => {
    const body = (await (await respond("tcar-04")).json()) as LineVehicles;
    expect(
      Object.fromEntries(
        body.vehicles.map((vehicle) => [vehicle.vehicle_id, vehicle.current_stop]),
      ),
    ).toEqual({
      "TCAR:Vehicle::5212:LOC": { stop_area_id: "tcar-st-hfrev", status: "IN_TRANSIT_TO" },
      "TCAR:Vehicle::3146:LOC": { stop_area_id: "tcar-st-ribou", status: "IN_TRANSIT_TO" },
      "TCAR:Vehicle::5209:LOC": { stop_area_id: "tcar-st-ribou", status: "STOPPED_AT" },
      // Quais absents de l'extrait de la correspondance.
      "TCAR:Vehicle::5301:LOC": null,
      "TCAR:Vehicle::5313:LOC": null,
      "TCAR:Vehicle::704:LOC": null,
    });
  });

  it("garde le statut « sur le point d'arriver » du flux", async () => {
    const response = await respondWithFeed({
      timestamp: TCAR_FEED_TIME,
      vehicles: [vehicle({ currentStatus: "INCOMING_AT", stopId: "TCAR:RIBOU0" })],
    });

    const body = (await response.json()) as LineVehicles;
    expect(body.vehicles[0]?.current_stop).toEqual({
      stop_area_id: "tcar-st-ribou",
      status: "INCOMING_AT",
    });
  });

  it("donne une zone d'arrêt courante null quand le flux ne publie pas de quai", async () => {
    const response = await respondWithFeed({
      timestamp: TCAR_FEED_TIME,
      vehicles: [vehicle({ stopId: null, currentStopSequence: null })],
    });

    const body = (await response.json()) as LineVehicles;
    expect(body.vehicles[0]?.current_stop).toBeNull();
  });

  it("retire les positions trop anciennes même quand le flux est encore à jour", async () => {
    // Les 20 rames restantes ont été relevées 4 s avant l'en-tête du flux.
    const response = await respond("tcar-90", { nowSeconds: TCAR_FEED_TIME + 117 });

    expect(await response.json()).toMatchObject({
      status: "live",
      feed: { age: 117 },
      vehicles: [],
    });
  });

  it("ne lit que le flux de l'exploitant de la ligne", async () => {
    const calls: string[] = [];

    const body = (await (await respond("tni-330", { calls })).json()) as LineVehicles;

    expect(calls).toEqual(["TNI"]);
    expect(body).toMatchObject({ covered: true, status: "live", vehicles: [] });
  });

  it("répond qu'une ligne TAE n'est pas couverte, sans lire de flux", async () => {
    const calls: string[] = [];

    const response = await respond("tae-f9", { calls });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, s-maxage=3600");
    expect(await response.json()).toEqual({
      generated_at: TCAR_FEED_TIME,
      covered: false,
      status: "unavailable",
      feed: null,
      vehicles: [],
    });
    expect(calls).toEqual([]);
  });

  it("répond 404 à une ligne inconnue", async () => {
    const response = await respond("tcar-inconnue");

    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("public, s-maxage=300");
  });

  it("lit la ligne dans le paramètre ajouté par le routage de Vercel", async () => {
    const response = await respond("tcar-90", {
      url: "https://rouen-bus.test/api/lines/[lineId]/vehicles?lineId=tcar-90",
    });

    expect(response.status).toBe(200);
  });

  it("signale un flux en panne sans véhicule, avec un cache court", async () => {
    const response = await respond("tcar-90", { failing: ["TCAR"] });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, s-maxage=10");
    expect(await response.json()).toEqual({
      generated_at: TCAR_FEED_TIME,
      covered: true,
      status: "unavailable",
      feed: { operator: "TCAR", ok: false, timestamp: null, age: null },
      vehicles: [],
    });
  });

  it("met en cache 20 s un flux à jour, 10 s un flux périmé", async () => {
    const live = await respond("tcar-90");
    const stale = await respond("tcar-90", { nowSeconds: TCAR_FEED_TIME + 180 });

    expect(live.headers.get("cache-control")).toBe(
      "public, s-maxage=20, stale-while-revalidate=40",
    );
    expect(stale.headers.get("cache-control")).toBe("public, s-maxage=10");
    expect(await stale.json()).toMatchObject({ status: "stale", vehicles: [] });
  });
});

describe("createLineVehiclesHandler", () => {
  it("répond 503 tant que la correspondance des lignes est illisible, puis la relit", async () => {
    let attempts = 0;
    const handle = createLineVehiclesHandler({
      reader: createVehicleReader({ fetch: fixtureFetch() }),
      loadLineRoutes: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error("ENOENT");
        return lineRoutes;
      },
      loadPlatforms: async () => platforms,
      now: () => TCAR_FEED_TIME * 1000,
    });
    const request = () => new Request("https://rouen-bus.test/api/lines/tcar-90/vehicles");
    const error = console.error;
    console.error = () => {};

    try {
      const failed = await handle(request());
      const recovered = await handle(request());

      expect(failed.status).toBe(503);
      expect(failed.headers.get("cache-control")).toBe("no-store");
      expect(recovered.status).toBe(200);
    } finally {
      console.error = error;
    }
  });

  it("traduit le quai courant en zone d'arrêt par la correspondance des quais", async () => {
    const handle = createLineVehiclesHandler({
      reader: createVehicleReader({ fetch: fixtureFetch() }),
      loadLineRoutes: async () => lineRoutes,
      loadPlatforms: async () => platforms,
      now: () => TCAR_FEED_TIME * 1000,
    });

    const response = await handle(new Request("https://rouen-bus.test/api/lines/tcar-04/vehicles"));

    const body = (await response.json()) as LineVehicles;
    expect(body.vehicles[0]?.current_stop).toEqual({
      stop_area_id: "tcar-st-hfrev",
      status: "IN_TRANSIT_TO",
    });
  });

  it("garde les véhicules, sans zone d'arrêt courante, tant que la correspondance des quais est illisible", async () => {
    let attempts = 0;
    const logged: unknown[] = [];
    const handle = createLineVehiclesHandler({
      reader: createVehicleReader({ fetch: fixtureFetch() }),
      loadLineRoutes: async () => lineRoutes,
      loadPlatforms: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error("ENOENT");
        return platforms;
      },
      now: () => TCAR_FEED_TIME * 1000,
    });
    const request = () => new Request("https://rouen-bus.test/api/lines/tcar-04/vehicles");
    const error = console.error;
    console.error = (...args: unknown[]) => logged.push(args);

    try {
      const degraded = await handle(request());
      const recovered = (await (await handle(request())).json()) as LineVehicles;

      expect(degraded.status).toBe(200);
      // Cache court : le retour de la zone d'arrêt courante doit se voir vite.
      expect(degraded.headers.get("cache-control")).toBe("public, s-maxage=10");
      const body = (await degraded.json()) as LineVehicles;
      expect(body.status).toBe("live");
      expect(body.vehicles).toHaveLength(6);
      expect(body.vehicles.every((vehicle) => vehicle.current_stop === null)).toBe(true);
      expect(logged).toHaveLength(1);
      expect(recovered.vehicles[0]?.current_stop).not.toBeNull();
    } finally {
      console.error = error;
    }
  });

  it("garde le cache d'une heure d'une ligne non couverte quand la correspondance des quais est illisible", async () => {
    const handle = createLineVehiclesHandler({
      reader: createVehicleReader({ fetch: fixtureFetch() }),
      loadLineRoutes: async () => lineRoutes,
      loadPlatforms: async () => {
        throw new Error("ENOENT");
      },
      now: () => TCAR_FEED_TIME * 1000,
    });
    const error = console.error;
    console.error = () => {};

    try {
      const response = await handle(
        new Request("https://rouen-bus.test/api/lines/tae-f9/vehicles"),
      );

      expect(response.headers.get("cache-control")).toBe("public, s-maxage=3600");
    } finally {
      console.error = error;
    }
  });

  it("journalise les deux échecs quand aucune correspondance n'est lisible", async () => {
    const logged: unknown[][] = [];
    const handle = createLineVehiclesHandler({
      reader: createVehicleReader({ fetch: fixtureFetch() }),
      loadLineRoutes: async () => {
        throw new Error("line-routes ENOENT");
      },
      loadPlatforms: async () => {
        throw new Error("stop-platforms ENOENT");
      },
      now: () => TCAR_FEED_TIME * 1000,
    });
    const error = console.error;
    console.error = (...args: unknown[]) => logged.push(args);

    try {
      const response = await handle(
        new Request("https://rouen-bus.test/api/lines/tcar-04/vehicles"),
      );

      expect(response.status).toBe(503);
      expect(logged.map(([, reason]) => (reason as Error).message).sort()).toEqual([
        "line-routes ENOENT",
        "stop-platforms ENOENT",
      ]);
    } finally {
      console.error = error;
    }
  });
});

describe("parseStopPlatforms", () => {
  it("lit la correspondance produite par le pipeline", () => {
    expect(parseStopPlatforms('{"tcar-st-ribou":["TCAR:RIBOU0","TCAR:RIBOU3"]}')).toEqual(
      new Map([["tcar-st-ribou", ["TCAR:RIBOU0", "TCAR:RIBOU3"]]]),
    );
  });

  it.each([
    ["un tableau", "[]"],
    // Ses caractères seraient pris pour des quais.
    ["une liste de quais remplacée par une chaîne", '{"tcar-st-hfrev":"TCAR:HFREV"}'],
    ["un quai qui n'est pas une chaîne", '{"tcar-st-hfrev":[12]}'],
  ])("rejette %s", (_case, json) => {
    expect(() => parseStopPlatforms(json)).toThrow();
  });
});

describe("parseLineRoutes", () => {
  it("lit la correspondance produite par le pipeline", () => {
    expect(
      parseLineRoutes(JSON.stringify({ "tcar-90": { operator: "TCAR", routeIds: ["TCAR:90"] } })),
    ).toEqual(new Map([["tcar-90", { operator: "TCAR", routeIds: ["TCAR:90"] }]]));
  });

  it.each([
    ["un tableau", "[]"],
    ["une ligne sans exploitant", '{"tcar-90":{"operator":"","routeIds":["TCAR:90"]}}'],
    ["une ligne sans route_id", '{"tcar-90":{"operator":"TCAR","routeIds":[]}}'],
    ["un route_id qui n'est pas une chaîne", '{"tcar-90":{"operator":"TCAR","routeIds":[90]}}'],
  ])("rejette %s", (_case, json) => {
    expect(() => parseLineRoutes(json)).toThrow();
  });
});
