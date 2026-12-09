import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SearchIndex } from "@rouen-bus/core";
import { SEARCH_INDEX_FILE } from "@rouen-bus/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildData } from "./build-data.ts";

let dir: string;

const GTFS: Record<string, string> = {
  "routes.txt": [
    "route_id,agency_id,route_short_name,route_long_name,route_type,route_color,route_text_color",
    "TCAR:90,TCAR,Métro,Boulingrin <> Technopôle,1,123E8B,FFFFFF",
    "TCAR:01,TCAR,F1,Plaine de la Ronce <> Stade Diochon,3,E6007E,FFFFFF",
  ].join("\n"),
  "stops.txt": [
    "stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station",
    "TCAR:ST:TARTS,Théâtre des Arts,49.4395,1.0898,1,",
    "TCAR:TARTS1,Théâtre des Arts,49.4395,1.0898,0,TCAR:ST:TARTS",
    "TCAR:ST:BOULI,Boulingrin,49.4467,1.1037,1,",
    "TCAR:BOULI1,Boulingrin,49.4467,1.1037,0,TCAR:ST:BOULI",
  ].join("\n"),
  "trips.txt": ["route_id,service_id,trip_id", "TCAR:90,S1,M1", "TCAR:01,S1,F1"].join("\n"),
  "stop_times.txt": [
    "trip_id,arrival_time,departure_time,stop_id,stop_sequence",
    "M1,08:00:00,08:00:00,TCAR:TARTS1,1",
    "M1,08:05:00,08:05:00,TCAR:BOULI1,2",
    "F1,09:00:00,09:00:00,TCAR:TARTS1,1",
  ].join("\n"),
};

const COMMUNES = {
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
};

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "build-data-"));
  await mkdir(join(dir, "gtfs"));
  for (const [name, content] of Object.entries(GTFS)) {
    await writeFile(join(dir, "gtfs", name), content);
  }
  await writeFile(join(dir, "communes.geojson"), JSON.stringify(COMMUNES));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("buildData", () => {
  it("écrit l'index de recherche du GTFS en cache dans le dossier des données", async () => {
    const outDir = join(dir, "data");

    const written = await buildData({
      gtfsDir: join(dir, "gtfs"),
      communesFile: join(dir, "communes.geojson"),
      outDir,
    });

    expect(written.map((file) => file.path)).toEqual([SEARCH_INDEX_FILE]);
    const index = JSON.parse(
      await readFile(join(outDir, SEARCH_INDEX_FILE), "utf8"),
    ) as SearchIndex;
    expect(index.lines.map((line) => line.shortName)).toEqual(["Métro", "F1"]);
    expect(index.stopAreas).toEqual([
      { id: "tcar-st-bouli", name: "Boulingrin", commune: "Rouen", lines: [0] },
      { id: "tcar-st-tarts", name: "Théâtre des Arts", commune: "Rouen", lines: [0, 1] },
    ]);
  });
});
