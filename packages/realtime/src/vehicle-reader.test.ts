import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createVehicleReader } from "./vehicle-reader.ts";

function fixture(name: string): Uint8Array {
  return readFileSync(new URL(`../fixtures/${name}.pb`, import.meta.url));
}

const bodies: Record<string, Uint8Array> = {
  "/dataflow/vehicle-tc-tr/download TCAR": fixture("tcar-vehicles"),
  "/dataflow/vehicule-tc-tr/download TNI": fixture("tni-vehicles"),
};

function fixtureFetch(calls: string[]): typeof fetch {
  return async (input) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const key = `${url.pathname} ${url.searchParams.get("provider")}`;
    calls.push(key);
    const body = bodies[key];
    return body ? new Response(body) : new Response(null, { status: 404 });
  };
}

describe("createVehicleReader", () => {
  it("lit les flux VehiclePositions de TCAR et TNI, chacun à son adresse", async () => {
    const calls: string[] = [];
    const reader = createVehicleReader({ fetch: fixtureFetch(calls) });

    const results = await reader.read();

    expect(
      results.map((result) => ({
        operator: result.operator,
        timestamp: result.ok ? result.timestamp : null,
        vehicles: result.ok ? result.vehicles.length : null,
      })),
    ).toEqual([
      { operator: "TCAR", timestamp: 1796755870, vehicles: 151 },
      { operator: "TNI", timestamp: 1796755840, vehicles: 0 },
    ]);
    expect(calls).toEqual([
      "/dataflow/vehicle-tc-tr/download TCAR",
      "/dataflow/vehicule-tc-tr/download TNI",
    ]);
  });

  it("ne lit que le flux de l'exploitant demandé", async () => {
    const calls: string[] = [];
    const reader = createVehicleReader({ fetch: fixtureFetch(calls) });

    await reader.read(["TNI"]);

    expect(calls).toEqual(["/dataflow/vehicule-tc-tr/download TNI"]);
  });
});
