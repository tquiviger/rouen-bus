import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  DataMeta,
  LineDetails,
  LineRoutesMap,
  SearchIndex,
  ServiceDates,
  StopDepartures,
} from "@rouen-bus/core";
import {
  DATA_META_FILE,
  LINE_ROUTES_FILE,
  lineDetailsFile,
  SEARCH_INDEX_FILE,
  SERVICE_DATES_FILE,
  STOP_PLATFORMS_FILE,
  stopDeparturesFile,
} from "@rouen-bus/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type BuildDataOptions, buildData } from "./build-data.ts";
import type { FeedMinimums } from "./feed-checks.ts";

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
  "trips.txt": [
    "route_id,service_id,trip_id,trip_headsign,direction_id,shape_id",
    "TCAR:90,S1,M1,Boulingrin ROUEN,0,TCAR:AUTO_M1",
    "TCAR:01,S1,F1,Stade Diochon PETIT-QUEVILLY,1,TCAR:AUTO_F1",
  ].join("\n"),
  "shapes.txt": [
    "shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence",
    "TCAR:AUTO_M1,49.4467,1.1037,3",
    "TCAR:AUTO_M1,49.4395,1.0898,1",
    "TCAR:AUTO_M1,49.443,1.1,2",
    "TCAR:AUTO_F1,49.4395,1.0898,1",
  ].join("\n"),
  "feed_info.txt": [
    "feed_publisher_name,feed_start_date,feed_end_date",
    "CITYWAY,20261202,20270829",
  ].join("\n"),
  "calendar_dates.txt": ["service_id,date,exception_type", "S1,20261209,1", "S1,20261208,1"].join(
    "\n",
  ),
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

/** Le petit GTFS de test passe tout juste les minimums. */
const MINIMUMS: FeedMinimums = { lines: 2, stopAreas: 2, trips: 2, stopTimes: 3 };

/** 8 décembre 2026, 11 h à Paris. */
const NOW = new Date("2026-12-08T10:00:00Z");

const build = (options: BuildDataOptions = {}) =>
  buildData({
    gtfsDir: join(dir, "gtfs"),
    communesFile: join(dir, "communes.geojson"),
    outDir: join(dir, "data"),
    now: NOW,
    minimums: MINIMUMS,
    ...options,
  });

describe("buildData", () => {
  it("écrit l'index de recherche du GTFS en cache dans le dossier des données", async () => {
    const outDir = join(dir, "data");

    const { written } = await build();

    expect(written.map((file) => file.path)).toContain(SEARCH_INDEX_FILE);
    const index = JSON.parse(
      await readFile(join(outDir, SEARCH_INDEX_FILE), "utf8"),
    ) as SearchIndex;
    expect(index.lines.map((line) => line.shortName)).toEqual(["Métro", "F1"]);
    expect(index.stopAreas).toEqual([
      {
        id: "tcar-st-bouli",
        name: "Boulingrin",
        commune: "Rouen",
        lines: [0],
        lat: 49.4467,
        lon: 1.1037,
      },
      {
        id: "tcar-st-tarts",
        name: "Théâtre des Arts",
        commune: "Rouen",
        lines: [0, 1],
        lat: 49.4395,
        lon: 1.0898,
      },
    ]);
  });

  it("écrit les départs de chaque zone d'arrêt et les dates de chaque service", async () => {
    const outDir = join(dir, "data");

    const { written } = await build();

    expect(written.map((file) => file.path)).toEqual(
      expect.arrayContaining([
        stopDeparturesFile("tcar-st-tarts"),
        stopDeparturesFile("tcar-st-bouli"),
        SERVICE_DATES_FILE,
      ]),
    );
    const read = async <T>(path: string) =>
      JSON.parse(await readFile(join(outDir, path), "utf8")) as T;
    expect(await read<StopDepartures>(stopDeparturesFile("tcar-st-tarts"))).toEqual({
      stopAreaId: "tcar-st-tarts",
      services: ["S1"],
      groups: [
        {
          line: "tcar-90",
          direction: 0,
          headsign: "Boulingrin ROUEN",
          stopId: "TCAR:TARTS1",
          departures: [[8 * 3600, 0, "M1", 1]],
        },
      ],
    });
    expect(await read<ServiceDates>(SERVICE_DATES_FILE)).toEqual({ S1: ["20261208", "20261209"] });
    // Un budget fait échouer le build si un fichier grossit : il déclenche aussi la mesure brotli.
    const budgetedOutputs = written.filter((file) => file.path !== STOP_PLATFORMS_FILE);
    expect(budgetedOutputs.every((file) => file.brotliBytes !== null)).toBe(true);
  });

  it("écrit le fichier de chaque ligne, avec ses sens et sa grille horaire", async () => {
    const outDir = join(dir, "data");

    const { written } = await build();

    expect(written.map((file) => file.path)).toEqual(
      expect.arrayContaining([lineDetailsFile("tcar-90"), lineDetailsFile("tcar-01")]),
    );
    const metro = JSON.parse(
      await readFile(join(outDir, lineDetailsFile("tcar-90")), "utf8"),
    ) as LineDetails;
    expect(metro.directions).toEqual([
      {
        direction: 0,
        label: "Boulingrin",
        from: [{ stopAreaId: "tcar-st-tarts", name: "Théâtre des Arts", commune: "Rouen" }],
        to: [{ stopAreaId: "tcar-st-bouli", name: "Boulingrin", commune: "Rouen" }],
        stops: ["tcar-st-tarts", "tcar-st-bouli"],
        variants: [[0, 1]],
        trips: [[0, 0, 8 * 60, 5]],
        trace: [
          [
            [1.0898, 49.4395],
            [1.1, 49.443],
            [1.1037, 49.4467],
          ],
        ],
      },
    ]);
    expect(metro.stopAreas["tcar-st-tarts"]).toEqual({
      name: "Théâtre des Arts",
      commune: "Rouen",
      lat: 49.4395,
      lon: 1.0898,
      connections: ["tcar-01"],
    });
  });

  it("signale les horaires sans heure, ignorés par les départs", async () => {
    await writeFile(
      join(dir, "gtfs", "stop_times.txt"),
      `${GTFS["stop_times.txt"]}\nM1,,,TCAR:TARTS1,3\nM1,,,TCAR:BOULI1,4`,
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      await build();

      expect(warn).toHaveBeenCalledWith(expect.stringContaining("2 horaire(s) sans heure"));
      expect(warn).toHaveBeenCalledWith(
        "2 horaire(s) sans heure dans stop_times.txt : absents des fichiers de lignes",
      );
    } finally {
      warn.mockRestore();
    }
  });

  it("signale les trajets sans shape, tracés d'arrêt à arrêt", async () => {
    await writeFile(
      join(dir, "gtfs", "trips.txt"),
      (GTFS["trips.txt"] ?? "").replace("TCAR:AUTO_M1", "INCONNUE").replace("TCAR:AUTO_F1", ""),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      await build();

      expect(warn).toHaveBeenCalledWith(
        "2 trajet(s) sans shape dans shapes.txt : tracé d'arrêt à arrêt",
      );
      const metro = JSON.parse(
        await readFile(join(dir, "data", lineDetailsFile("tcar-90")), "utf8"),
      ) as LineDetails;
      expect(metro.directions[0]?.trace).toEqual([
        [
          [1.0898, 49.4395],
          [1.1037, 49.4467],
        ],
      ]);
    } finally {
      warn.mockRestore();
    }
  });

  it("écrit les quais de chaque zone d'arrêt pour la fonction temps réel", async () => {
    await build();

    expect(JSON.parse(await readFile(join(dir, "data", STOP_PLATFORMS_FILE), "utf8"))).toEqual({
      "tcar-st-bouli": ["TCAR:BOULI1"],
      "tcar-st-tarts": ["TCAR:TARTS1"],
    });
  });

  it("écrit l'exploitant et les route_id de chaque ligne pour la fonction des véhicules", async () => {
    await build();

    const lineRoutes = JSON.parse(
      await readFile(join(dir, "data", LINE_ROUTES_FILE), "utf8"),
    ) as LineRoutesMap;
    expect(lineRoutes["tcar-90"]).toEqual({ operator: "TCAR", routeIds: ["TCAR:90"] });
  });

  it("date les données du build et de la période de validité du flux", async () => {
    await build();

    const meta = JSON.parse(await readFile(join(dir, "data", DATA_META_FILE), "utf8")) as DataMeta;
    expect(meta).toEqual({
      generatedAt: "2026-12-08T10:00:00.000Z",
      validity: { start: "20261202", end: "20270829" },
    });
  });

  it("déduit la période de validité des dates de service sans feed_info.txt", async () => {
    await rm(join(dir, "gtfs", "feed_info.txt"));

    await build();

    const meta = JSON.parse(await readFile(join(dir, "data", DATA_META_FILE), "utf8")) as DataMeta;
    expect(meta.validity).toEqual({ start: "20261208", end: "20261209" });
  });

  it("résume le flux et avertit d'une fin de service proche", async () => {
    const { summary, warnings } = await build();

    expect(summary).toEqual({
      lines: 2,
      stopAreas: 2,
      trips: 2,
      stopTimes: 3,
      feedStart: "20261202",
      feedEnd: "20270829",
      serviceDates: ["20261208", "20261209"],
      tripsWithoutService: 0,
    });
    expect(warnings).toEqual(["le dernier trajet circule le 09/12/2026, dans moins de 7 jours"]);
  });

  it("rejette un flux incohérent sans toucher aux données en place", async () => {
    const outDir = join(dir, "data");
    await mkdir(outDir);
    await writeFile(join(outDir, SEARCH_INDEX_FILE), "données valides");
    await rm(join(dir, "gtfs", "calendar_dates.txt"));

    const rejected = build({ minimums: { ...MINIMUMS, stopTimes: 4 } });

    await expect(rejected).rejects.toThrow("3 horaires, minimum 4");
    await expect(rejected).rejects.toThrow("aucun trajet ne circule du 08/12/2026 au 14/12/2026");
    await expect(rejected).rejects.toThrow("Horaires : 3");
    expect((await readdir(dir)).sort()).toEqual(["communes.geojson", "data", "gtfs"]);
    expect(await readdir(outDir)).toEqual([SEARCH_INDEX_FILE]);
    expect(await readFile(join(outDir, SEARCH_INDEX_FILE), "utf8")).toBe("données valides");
  });

  it("se replie sur les dates de service sans feed_info.txt", async () => {
    await rm(join(dir, "gtfs", "feed_info.txt"));

    await expect(build({ now: new Date("2026-12-10T10:00:00Z") })).rejects.toThrow(
      "la période de validité a pris fin le 09/12/2026",
    );
  });
});
