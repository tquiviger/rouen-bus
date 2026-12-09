import { existsSync } from "node:fs";
import { join } from "node:path";
import type { LineDetails, LonLat, Route, StopArea, StopTime, Trip } from "@rouen-bus/core";
import { tripPassages } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { buildLineDetails } from "./line-details.ts";
import { buildLines } from "./lines.ts";
import { loadStopAreas } from "./load-stop-areas.ts";
import { COMMUNES_FILE, GTFS_DIR } from "./paths.ts";
import { readTable } from "./read-table.ts";

function route(routeId: string, shortName: string, type = 3): Route {
  return {
    routeId,
    agencyId: "TCAR",
    shortName,
    longName: `Ligne ${shortName}`,
    type,
    color: "#123E8B",
    textColor: "#FFFFFF",
  };
}

const ROUEN = { code: "76540", name: "Rouen" };

/** Zone d'arrêt « x » au quai unique « Q:x ». */
function stopArea(id: string, routeIds: string[], commune: typeof ROUEN | null = ROUEN): StopArea {
  return {
    id,
    name: id.toUpperCase(),
    lat: 49.44,
    lon: 1.09,
    commune,
    platformIds: [`Q:${id}`],
    routeIds,
  };
}

function trip(tripId: string, serviceId: string, directionId: 0 | 1 | null = 0): Trip {
  return {
    tripId,
    routeId: "R",
    serviceId,
    headsign: "GIROUETTE BRUTE",
    directionId,
    shapeId: null,
  };
}

/** Horaires d'un trajet : zone d'arrêt et heure (HH:MM) par arrêt, dans l'ordre du parcours. */
function stopTimes(tripId: string, ...calls: [areaId: string, time: string][]): StopTime[] {
  return calls.map(([areaId, time], index) => {
    const [hours, minutes] = time.split(":").map(Number) as [number, number];
    const seconds = hours * 3600 + minutes * 60;
    return {
      tripId,
      stopId: `Q:${areaId}`,
      stopSequence: (index + 1) * 10,
      arrivalTime: seconds,
      departureTime: seconds,
      pickupType: 0,
      dropOffType: 0,
    };
  });
}

const ROUTES = [route("R", "Métro", 1), route("O", "F1")];

async function build(
  areaIds: string[],
  trips: Trip[],
  times: StopTime[],
  routes: Route[] = ROUTES,
): Promise<LineDetails> {
  const details = await buildLineDetails({
    lines: buildLines(routes),
    stopAreas: areaIds.map((id) => stopArea(id, ["R"])),
    trips,
    stopTimes: times,
  });
  const metro = details.find((detail) => detail.line.id === "r");
  if (!metro) throw new Error("ligne R absente");
  return metro;
}

/** Grille lisible : par trajet, la zone d'arrêt et l'heure HH:MM de chaque passage. */
function grid(details: LineDetails, direction = 0): string[][] {
  const dir = details.directions[direction];
  if (!dir) return [];
  return dir.trips.map((t) =>
    tripPassages(dir, t).map(({ row, time }) => {
      const hh = String(Math.floor(time / 3600)).padStart(2, "0");
      const mm = String((time / 60) % 60).padStart(2, "0");
      return `${dir.stops[row]} ${hh}:${mm}`;
    }),
  );
}

describe("buildLineDetails", () => {
  it("décrit la ligne, ses arrêts, ses terminus et sa grille horaire", async () => {
    const details = await buildLineDetails({
      lines: buildLines(ROUTES),
      stopAreas: [stopArea("a", ["R"]), stopArea("b", ["O", "R"]), stopArea("c", ["R"], null)],
      trips: [trip("T1", "SEM")],
      stopTimes: stopTimes("T1", ["a", "08:00"], ["b", "08:03"], ["c", "08:07"]),
    });

    expect(details.map((detail) => detail.line.id)).toEqual(["r", "o"]);
    expect(details[0]).toEqual({
      line: {
        id: "r",
        shortName: "Métro",
        longName: "Ligne Métro",
        color: "#123E8B",
        textColor: "#FFFFFF",
        mode: "metro",
      },
      services: ["SEM"],
      stopAreas: {
        a: { name: "A", commune: "Rouen", lat: 49.44, lon: 1.09, connections: [] },
        b: { name: "B", commune: "Rouen", lat: 49.44, lon: 1.09, connections: ["o"] },
        c: { name: "C", commune: null, lat: 49.44, lon: 1.09, connections: [] },
      },
      directions: [
        {
          direction: 0,
          label: "C",
          from: [{ stopAreaId: "a", name: "A", commune: "Rouen" }],
          to: [{ stopAreaId: "c", name: "C", commune: null }],
          stops: ["a", "b", "c"],
          variants: [[0, 1, 2]],
          trips: [[0, 0, 8 * 60, 3, 4]],
          trace: [],
        },
      ],
    });
    expect(details[1]).toMatchObject({ services: [], stopAreas: {}, directions: [] });
  });

  it("fusionne les branches d'un sens en Y : tronc commun puis chaque branche", async () => {
    const details = await build(
      ["a", "b", "c", "d", "e", "f"],
      [trip("T1", "SEM"), trip("T2", "SEM"), trip("T3", "SEM")],
      [
        ...stopTimes("T1", ["a", "08:00"], ["b", "08:02"], ["c", "08:04"], ["d", "08:06"]),
        ...stopTimes("T2", ["a", "08:10"], ["b", "08:12"], ["e", "08:15"], ["f", "08:17"]),
        ...stopTimes("T3", ["a", "08:20"], ["b", "08:22"], ["c", "08:24"], ["d", "08:26"]),
      ],
    );

    const [south] = details.directions;
    expect(south?.stops).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(south?.label).toBe("D ou F");
    expect(south?.to.map((t) => t.stopAreaId)).toEqual(["d", "f"]);
    expect(grid(details)).toEqual([
      ["a 08:00", "b 08:02", "c 08:04", "d 08:06"],
      ["a 08:10", "b 08:12", "e 08:15", "f 08:17"],
      ["a 08:20", "b 08:22", "c 08:24", "d 08:26"],
    ]);
  });

  it("fusionne des branches qui convergent vers un tronc commun", async () => {
    const details = await build(
      ["a", "b", "c", "d", "e"],
      [trip("T1", "SEM", 1), trip("T2", "SEM", 1)],
      [
        ...stopTimes("T1", ["a", "08:00"], ["b", "08:02"], ["d", "08:04"], ["e", "08:06"]),
        ...stopTimes("T2", ["c", "08:01"], ["d", "08:03"], ["e", "08:05"]),
      ],
    );

    const [north] = details.directions;
    expect(north?.direction).toBe(1);
    expect(north?.stops).toEqual(["a", "b", "c", "d", "e"]);
    expect(north?.from.map((t) => t.stopAreaId)).toEqual(["a", "c"]);
    expect(north?.label).toBe("E");
  });

  it("trie les trajets par heure aux arrêts communs, pas par heure de départ", async () => {
    // Deux branches convergent en c : T2 part plus tôt de sa branche mais passe en c après T1.
    const details = await build(
      ["a", "b", "x", "c", "d"],
      [trip("T1", "SEM"), trip("T2", "SEM"), trip("T3", "SEM")],
      [
        ...stopTimes("T1", ["a", "08:00"], ["b", "08:05"], ["c", "08:10"], ["d", "08:15"]),
        ...stopTimes("T2", ["x", "07:55"], ["c", "08:12"], ["d", "08:17"]),
        ...stopTimes("T3", ["a", "08:01"], ["b", "08:06"], ["c", "08:11"], ["d", "08:16"]),
      ],
    );

    expect(grid(details).map((passages) => passages.find((p) => p.startsWith("c ")))).toEqual([
      "c 08:10",
      "c 08:11",
      "c 08:12",
    ]);
  });

  it("place un trajet partiel sur les rangs du parcours complet sans créer d'arrêt", async () => {
    const details = await build(
      ["a", "b", "c", "d"],
      [trip("T1", "SEM"), trip("T2", "SEM")],
      [
        ...stopTimes("T1", ["a", "08:00"], ["b", "08:02"], ["c", "08:04"], ["d", "08:06"]),
        ...stopTimes("T2", ["b", "07:00"], ["c", "07:02"]),
      ],
    );

    expect(details.directions[0]?.stops).toEqual(["a", "b", "c", "d"]);
    expect(details.directions[0]?.variants).toEqual([
      [0, 1, 2, 3],
      [1, 2],
    ]);
    expect(grid(details)).toEqual([
      ["b 07:00", "c 07:02"],
      ["a 08:00", "b 08:02", "c 08:04", "d 08:06"],
    ]);
  });

  it("donne deux rangs à une zone d'arrêt desservie deux fois par un trajet en boucle", async () => {
    const details = await build(
      ["a", "b", "c"],
      [trip("T1", "SEM"), trip("T2", "SEM")],
      [
        ...stopTimes("T1", ["a", "08:00"], ["b", "08:02"], ["c", "08:04"], ["a", "08:06"]),
        ...stopTimes("T2", ["a", "09:00"], ["b", "09:02"]),
      ],
    );

    const [loop] = details.directions;
    expect(loop?.stops).toEqual(["a", "b", "c", "a"]);
    expect(loop?.variants).toEqual([
      [0, 1, 2, 3],
      [0, 1],
    ]);
    expect(loop?.from.map((t) => t.stopAreaId)).toEqual(["a"]);
  });

  it("écarte du libellé un terminus de moins de 10 % des trajets", async () => {
    const full = Array.from({ length: 10 }, (_, i) => `T${i}`);
    const details = await build(
      ["a", "b", "c"],
      [...full.map((id) => trip(id, "SEM")), trip("P", "SEM")],
      [
        ...full.flatMap((id, i) =>
          stopTimes(id, ["a", `0${i}:00`], ["b", `0${i}:05`], ["c", `0${i}:09`]),
        ),
        ...stopTimes("P", ["a", "10:00"], ["b", "10:05"]),
      ],
    );

    expect(details.directions[0]?.label).toBe("C");
    expect(details.directions[0]?.to.map((t) => t.stopAreaId)).toEqual(["c"]);
  });

  it("ajoute la commune au libellé quand le nom du terminus existe ailleurs dans le réseau", async () => {
    const [details] = await buildLineDetails({
      lines: buildLines([route("R", "10")]),
      stopAreas: [
        stopArea("a", ["R"]),
        {
          ...stopArea("mairie-bihorel", ["R"]),
          name: "Mairie",
          commune: { code: "1", name: "Bihorel" },
        },
        {
          ...stopArea("mairie-darnetal", []),
          name: "Mairie",
          commune: { code: "2", name: "Darnétal" },
        },
      ],
      trips: [trip("T1", "SEM")],
      stopTimes: stopTimes("T1", ["a", "08:00"], ["mairie-bihorel", "08:05"]),
    });

    expect(details?.directions[0]?.label).toBe("Mairie (Bihorel)");
    expect(details?.directions[0]?.to).toEqual([
      { stopAreaId: "mairie-bihorel", name: "Mairie", commune: "Bihorel" },
    ]);
  });

  it("regroupe par direction_id, pas par girouette, et référence les services de la ligne", async () => {
    const details = await build(
      ["a", "b"],
      [
        { ...trip("T1", "SEM", 0), headsign: "B" },
        { ...trip("T2", "DIM", 0), headsign: "Autre" },
        trip("T3", "SEM", 1),
      ],
      [
        ...stopTimes("T1", ["a", "08:00"], ["b", "08:05"]),
        ...stopTimes("T2", ["a", "09:00"], ["b", "09:05"]),
        ...stopTimes("T3", ["b", "08:30"], ["a", "08:35"]),
      ],
    );

    expect(details.services).toEqual(["DIM", "SEM"]);
    expect(details.directions.map((d) => [d.direction, d.label, d.trips.map((t) => t[0])])).toEqual(
      [
        [0, "B", [1, 0]],
        [1, "A", [1]],
      ],
    );
  });
});

describe("buildLineDetails, tracé", () => {
  /** Zones d'arrêt a, b, c alignées d'ouest en est, e au nord-est de b. */
  const POSITIONS: Record<string, LonLat> = {
    a: [1.08, 49.44],
    b: [1.087, 49.44],
    c: [1.094, 49.44],
    e: [1.09, 49.445],
  };
  const S1: LonLat[] = [
    [1.08, 49.44],
    [1.0835, 49.4400000001],
    [1.087, 49.44],
    [1.094, 49.443123456],
  ];
  const S2: LonLat[] = [
    [1.08, 49.44],
    [1.087, 49.44],
    [1.09, 49.445],
  ];

  function shapeTrip(tripId: string, shapeId: string | null): Trip {
    return { ...trip(tripId, "SEM"), shapeId };
  }

  async function traceBuild(
    trips: Trip[],
    times: StopTime[],
    shapes: ReadonlyMap<string, readonly LonLat[]>,
  ): Promise<{ details: LineDetails; shapeless: number }> {
    const counter = { shapeless: 0 };
    const [details] = await buildLineDetails({
      lines: buildLines([route("R", "Métro", 1)]),
      stopAreas: Object.entries(POSITIONS).map(([id, [lon, lat]]) => ({
        ...stopArea(id, ["R"]),
        lat,
        lon,
      })),
      trips,
      stopTimes: times,
      shapes,
      counter,
    });
    if (!details) throw new Error("ligne R absente");
    return { details, shapeless: counter.shapeless };
  }

  it("dessine la shape des trajets, simplifiée et arrondie à 5 décimales", async () => {
    const { details, shapeless } = await traceBuild(
      [shapeTrip("T1", "S1")],
      stopTimes("T1", ["a", "08:00"], ["b", "08:02"], ["c", "08:04"]),
      new Map([["S1", S1]]),
    );

    expect(details.directions[0]?.trace).toEqual([
      [
        [1.08, 49.44],
        [1.087, 49.44],
        [1.094, 49.44312],
      ],
    ]);
    expect(shapeless).toBe(0);
  });

  it("donne un tracé à chaque variante, la plus fréquente en premier", async () => {
    const { details } = await traceBuild(
      [shapeTrip("T1", "S2"), shapeTrip("T2", "S1"), shapeTrip("T3", "S1")],
      [
        ...stopTimes("T1", ["a", "07:00"], ["b", "07:02"], ["e", "07:05"]),
        ...stopTimes("T2", ["a", "08:00"], ["b", "08:02"], ["c", "08:04"]),
        ...stopTimes("T3", ["a", "09:00"], ["b", "09:02"], ["c", "09:04"]),
      ],
      new Map([
        ["S1", S1],
        ["S2", S2],
      ]),
    );

    expect(details.directions[0]?.trace).toEqual([
      [
        [1.08, 49.44],
        [1.087, 49.44],
        [1.094, 49.44312],
      ],
      S2,
    ]);
  });

  it("fusionne les tracés identiques après simplification, d'une même shape ou non", async () => {
    const { details } = await traceBuild(
      [shapeTrip("T1", "S1"), shapeTrip("T2", "S1-copie"), shapeTrip("T3", "S1")],
      [
        ...stopTimes("T1", ["a", "08:00"], ["b", "08:02"], ["c", "08:04"]),
        ...stopTimes("T2", ["a", "09:00"], ["b", "09:02"], ["c", "09:04"]),
        // Trajet partiel : autre variante, même shape.
        ...stopTimes("T3", ["b", "10:02"], ["c", "10:04"]),
      ],
      new Map([
        ["S1", S1],
        ["S1-copie", [...S1.slice(0, 2), [1.0852, 49.44], ...S1.slice(2)]],
      ]),
    );

    expect(details.directions[0]?.variants).toHaveLength(2);
    expect(details.directions[0]?.trace).toHaveLength(1);
  });

  it("relie en ligne droite les zones d'arrêt d'un trajet sans shape ou à shape inconnue, et les compte", async () => {
    const { details, shapeless } = await traceBuild(
      [shapeTrip("T1", null), shapeTrip("T2", "absente"), shapeTrip("T3", null)],
      [
        ...stopTimes("T1", ["a", "08:00"], ["b", "08:02"], ["e", "08:05"]),
        ...stopTimes("T2", ["a", "09:00"], ["c", "09:04"]),
        ...stopTimes("T3", ["a", "10:00"], ["b", "10:02"], ["e", "10:05"]),
      ],
      new Map(),
    );

    expect(details.directions[0]?.trace).toEqual([
      [POSITIONS.a, POSITIONS.b, POSITIONS.e],
      [POSITIONS.a, POSITIONS.c],
    ]);
    expect(shapeless).toBe(3);
  });

  it("relie les zones d'arrêt d'un trajet dont la shape a moins de deux points, et le compte", async () => {
    const { details, shapeless } = await traceBuild(
      [shapeTrip("T1", "point")],
      stopTimes("T1", ["a", "08:00"], ["b", "08:02"], ["e", "08:05"]),
      new Map([["point", [POSITIONS.a as LonLat]]]),
    );

    expect(details.directions[0]?.trace).toEqual([[POSITIONS.a, POSITIONS.b, POSITIONS.e]]);
    expect(shapeless).toBe(1);
  });

  it("donne à chaque zone d'arrêt sa position arrondie à 5 décimales", async () => {
    const [details] = await buildLineDetails({
      lines: buildLines([route("R", "Métro", 1)]),
      stopAreas: [
        { ...stopArea("a", ["R"]), lat: 49.4412345678, lon: 1.0898765432 },
        stopArea("b", ["R"]),
      ],
      trips: [trip("T1", "SEM")],
      stopTimes: stopTimes("T1", ["a", "08:00"], ["b", "08:02"]),
    });

    expect(details?.stopAreas.a).toMatchObject({ lat: 49.44123, lon: 1.08988 });
  });
});

describe.skipIf(!existsSync(join(GTFS_DIR, "stop_times.txt")))(
  "buildLineDetails sur le GTFS en cache",
  () => {
    it("ordonne le Métro vers le sud : tronc commun puis ses deux branches", async () => {
      const routes: Route[] = [];
      for await (const row of readTable(GTFS_DIR, "routes")) routes.push(row);
      const trips: Trip[] = [];
      for await (const row of readTable(GTFS_DIR, "trips")) trips.push(row);
      const details = await buildLineDetails({
        lines: buildLines(routes.filter((r) => r.type === 1)),
        stopAreas: await loadStopAreas(GTFS_DIR, COMMUNES_FILE),
        trips,
        stopTimes: readTable(GTFS_DIR, "stop_times"),
      });

      const [south, north] = details[0]?.directions ?? [];
      expect(south?.label).toBe("Technopôle ou Georges Braque");
      expect(south?.from.map((t) => t.name)).toEqual(["Boulingrin"]);
      expect(south?.to.map((t) => t.commune)).toEqual([
        "Saint-Étienne-du-Rouvray",
        "Le Grand-Quevilly",
      ]);
      expect(north?.label).toBe("Boulingrin");
      const names = south?.stops.map((id) => details[0]?.stopAreas[id]?.name) ?? [];
      const europe = names.indexOf("Europe");
      expect(names.slice(0, 2)).toEqual(["Boulingrin", "Beauvoisine"]);
      expect(names.indexOf("Technopôle")).toBeGreaterThan(europe);
      expect(names.indexOf("Georges Braque")).toBeGreaterThan(europe);
      expect(new Set(names).size).toBe(names.length);
    }, 60_000);
  },
);
