import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadStopAreas } from "./load-stop-areas.ts";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "stop-areas-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("loadStopAreas", () => {
  it("construit les zones d'arrêt depuis un dossier GTFS et un fichier de contours", async () => {
    await writeFile(
      join(dir, "stops.txt"),
      "stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station\n" +
        'TCAR:ST:TARTS,"Théâtre des Arts",49.4395,1.0898,1,\n' +
        'TCAR:TART8,"Théâtre des Arts",49.4388,1.0898,0,TCAR:ST:TARTS\n' +
        'TAE:ST:THEATREDESARTS,"Théâtre des Arts",49.4386,1.0908,1,\n' +
        'TAE:9105,"Théâtre des Arts",49.4386,1.0908,0,TAE:ST:THEATREDESARTS\n',
    );
    await writeFile(
      join(dir, "trips.txt"),
      "route_id,service_id,trip_id,direction_id\nTCAR:90,S,T1,0\nTAE:F9,S,T2,1\n",
    );
    await writeFile(
      join(dir, "stop_times.txt"),
      "trip_id,arrival_time,departure_time,stop_id,stop_sequence\n" +
        "T1,08:00:00,08:00:00,TCAR:TART8,1\n" +
        "T2,08:05:00,08:05:00,TAE:9105,1\n",
    );
    const communes = join(dir, "communes.geojson");
    await writeFile(
      communes,
      JSON.stringify({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { code: "76540", name: "Rouen" },
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [1.0, 49.4],
                  [1.2, 49.4],
                  [1.2, 49.5],
                  [1.0, 49.5],
                  [1.0, 49.4],
                ],
              ],
            },
          },
        ],
      }),
    );

    expect(await loadStopAreas(dir, communes)).toEqual([
      {
        id: "tcar-st-tarts",
        name: "Théâtre des Arts",
        lat: 49.4395,
        lon: 1.0898,
        commune: { code: "76540", name: "Rouen" },
        platformIds: ["TAE:9105", "TCAR:TART8"],
        routeIds: ["TAE:F9", "TCAR:90"],
      },
    ]);
  });
});
