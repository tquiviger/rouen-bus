import type { Stop } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { buildStopAreas, type StopAreaSources } from "./stop-areas.ts";

function gtfsStopArea(stopId: string, name: string, lat: number, lon: number): Stop {
  return { stopId, name, lat, lon, locationType: 1, parentStation: null };
}

function platform(stopId: string, parentStation: string | null, lat = 49.44, lon = 1.09): Stop {
  return { stopId, name: stopId, lat, lon, locationType: 0, parentStation };
}

function sources(overrides: Partial<StopAreaSources>): StopAreaSources {
  return { stops: [], trips: [], stopTimes: [], communeAt: () => null, ...overrides };
}

describe("buildStopAreas", () => {
  it("rattache chaque quai à sa zone d'arrêt", () => {
    const areas = buildStopAreas(
      sources({
        stops: [
          gtfsStopArea("TCAR:ST:BOULI", "Boulingrin", 49.4467, 1.1037),
          platform("TCAR:BOULI2", "TCAR:ST:BOULI"),
          gtfsStopArea("TCAR:ST:GARE", "Gare - Rue Verte", 49.4489, 1.0937),
          platform("TCAR:BOULI1", "TCAR:ST:BOULI"),
          platform("TCAR:GARE1", "TCAR:ST:GARE"),
        ],
      }),
    );

    expect(areas.map((a) => [a.name, a.platformIds])).toEqual([
      ["Boulingrin", ["TCAR:BOULI1", "TCAR:BOULI2"]],
      ["Gare - Rue Verte", ["TCAR:GARE1"]],
    ]);
  });

  it("donne à chaque zone un identifiant d'URL dérivé de son stop_id", () => {
    const areas = buildStopAreas(
      sources({ stops: [gtfsStopArea("TCAR:ST:TARTS", "Théâtre des Arts", 49.4395, 1.0898)] }),
    );

    expect(areas.map((a) => a.id)).toEqual(["tcar-st-tarts"]);
  });

  it("refuse deux zones distinctes qui donneraient le même identifiant", () => {
    const sourcesWithCollision = sources({
      stops: [
        gtfsStopArea("TCAR:ST:A-B", "Lieu A", 49.4, 1.0),
        gtfsStopArea("TCAR:ST:A:B", "Lieu B", 49.5, 1.1),
      ],
    });

    expect(() => buildStopAreas(sourcesWithCollision)).toThrow("tcar-st-a-b");
  });

  it("fait d'un quai sans zone d'arrêt sa propre zone", () => {
    const areas = buildStopAreas(
      sources({
        stops: [{ ...platform("TAE:1001", null, 49.2745, 1.0404), name: "Parc du Manoir" }],
      }),
    );

    expect(areas).toEqual([
      expect.objectContaining({
        id: "tae-1001",
        name: "Parc du Manoir",
        lat: 49.2745,
        lon: 1.0404,
        platformIds: ["TAE:1001"],
      }),
    ]);
  });

  it("fusionne les zones homonymes d'exploitants différents, sans absorber la zone voisine", () => {
    // Lignes réelles de stops.txt (GTFS du 2 décembre 2026) : les deux « Théâtre des Arts »
    // sont à 126 m l'une de l'autre, « Cathédrale » à 147 m de celle de TAE.
    const stops: Stop[] = [
      gtfsStopArea("TAE:ST:THEATREDESARTS", "Théâtre des Arts", 49.438585, 1.090825),
      gtfsStopArea("TCAR:ST:CATHE", "Cathédrale", 49.439643, 1.092047),
      gtfsStopArea("TCAR:ST:TARTS", "Théâtre des Arts", 49.439506, 1.089813),
      platform("TAE:9105", "TAE:ST:THEATREDESARTS", 49.438587, 1.090853),
      platform("TAE:9106", "TAE:ST:THEATREDESARTS", 49.438582, 1.090796),
      platform("TCAR:CATHE1", "TCAR:ST:CATHE", 49.439544, 1.092442),
      platform("TCAR:CATHE2", "TCAR:ST:CATHE", 49.439742, 1.091652),
      platform("TCAR:TART71", "TCAR:ST:TARTS", 49.438428, 1.091435),
      platform("TCAR:TART8", "TCAR:ST:TARTS", 49.438852, 1.089813),
      platform("TCAR:TART90", "TCAR:ST:TARTS", 49.438418, 1.090458),
      platform("TCAR:TARTS0", "TCAR:ST:TARTS", 49.44004, 1.08922),
      platform("TCAR:TARTS1", "TCAR:ST:TARTS", 49.440097, 1.089466),
      platform("TCAR:TARTT1", "TCAR:ST:TARTS", 49.4403, 1.089144),
      platform("TCAR:TARTT2", "TCAR:ST:TARTS", 49.440408, 1.089155),
    ];

    const areas = buildStopAreas(sources({ stops }));

    expect(areas.map((a) => [a.id, a.name, a.lat, a.lon, a.platformIds])).toEqual([
      ["tcar-st-cathe", "Cathédrale", 49.439643, 1.092047, ["TCAR:CATHE1", "TCAR:CATHE2"]],
      [
        "tcar-st-tarts",
        "Théâtre des Arts",
        49.439506,
        1.089813,
        [
          "TAE:9105",
          "TAE:9106",
          "TCAR:TART71",
          "TCAR:TART8",
          "TCAR:TART90",
          "TCAR:TARTS0",
          "TCAR:TARTS1",
          "TCAR:TARTT1",
          "TCAR:TARTT2",
        ],
      ],
    ]);
  });

  it("compare les noms sans casse, accents ni ponctuation", () => {
    const areas = buildStopAreas(
      sources({
        stops: [
          gtfsStopArea("TCAR:ST:GUYNE", "Rond-point Guynemer", 49.4006, 1.0551),
          gtfsStopArea("TAE:ST:RPGUYNEMER", "Rond-Point  Guynémer", 49.4007, 1.0552),
        ],
      }),
    );

    expect(areas.map((a) => [a.id, a.name])).toEqual([["tcar-st-guyne", "Rond-point Guynemer"]]);
  });

  it("garde séparées les zones homonymes éloignées", () => {
    const areas = buildStopAreas(
      sources({
        stops: [
          gtfsStopArea("TCAR:ST:CHARC", "Collège Charcot", 49.4196, 1.0607),
          gtfsStopArea("TCAR:ST:TRCHA", "Collège Charcot", 49.4856, 0.7782),
        ],
      }),
    );

    expect(areas.map((a) => a.id)).toEqual(["tcar-st-charc", "tcar-st-trcha"]);
  });

  it("fusionne deux zones quasi confondues même si leurs noms diffèrent", () => {
    // Coordonnées réelles : 4 m d'écart.
    const areas = buildStopAreas(
      sources({
        stops: [
          gtfsStopArea("TAE:ST:CIMETIEREJEANJAURES", "Cimetiere J. Jaures", 49.3497, 1.0961),
          gtfsStopArea("TCAR:ST:CIMJJ", "Cimetière Jean Jaurès", 49.34973, 1.09604),
        ],
      }),
    );

    expect(areas.map((a) => [a.id, a.name])).toEqual([["tcar-st-cimjj", "Cimetière Jean Jaurès"]]);
  });

  it("préfère TCAR, puis TAE, puis TNI pour représenter une zone fusionnée", () => {
    const areas = buildStopAreas(
      sources({
        stops: [
          gtfsStopArea("TNI:ST:11957", "DUCLAIR Eglise", 49.4826, 0.8758),
          gtfsStopArea("TAE:ST:EGLISE", "Église", 49.4826, 0.8758),
        ],
      }),
    );

    expect(areas.map((a) => [a.id, a.name])).toEqual([["tae-st-eglise", "Église"]]);
  });

  it("fusionne de proche en proche, y compris chez un même exploitant, et départage par stop_id", () => {
    // « Champ de Foire » à Elbeuf : B est à environ 200 m de A, C à environ 200 m de B
    // mais à environ 400 m de A.
    const areas = buildStopAreas(
      sources({
        stops: [
          gtfsStopArea("TAE:ST:CHAMPDEFOIRESCO", "Champ de Foire", 49.29, 1.0118),
          gtfsStopArea("TAE:ST:CHAMPDEFOIREF9", "Champ de Foire", 49.29, 1.009),
          gtfsStopArea("TAE:ST:CHAMPDEFOIRE", "Champ de Foire", 49.29, 1.0063),
        ],
      }),
    );

    expect(areas.map((a) => [a.id, a.lon])).toEqual([["tae-st-champdefoire", 1.0063]]);
  });

  it("liste les lignes desservies par les quais de chaque zone, tous exploitants confondus", () => {
    const areas = buildStopAreas(
      sources({
        stops: [
          gtfsStopArea("TCAR:ST:TARTS", "Théâtre des Arts", 49.439506, 1.089813),
          gtfsStopArea("TAE:ST:THEATREDESARTS", "Théâtre des Arts", 49.438585, 1.090825),
          gtfsStopArea("TCAR:ST:BOULI", "Boulingrin", 49.4467, 1.1037),
          platform("TCAR:TART8", "TCAR:ST:TARTS"),
          platform("TCAR:TARTS0", "TCAR:ST:TARTS"),
          platform("TAE:9105", "TAE:ST:THEATREDESARTS"),
          platform("TCAR:BOULI1", "TCAR:ST:BOULI"),
        ],
        trips: [
          { tripId: "T1", routeId: "TCAR:90" },
          { tripId: "T2", routeId: "TCAR:01" },
          { tripId: "T3", routeId: "TCAR:01" },
          { tripId: "T4", routeId: "TAE:F9" },
          { tripId: "T5", routeId: "TCAR:20" },
        ],
        stopTimes: [
          { tripId: "T1", stopId: "TCAR:TART8" },
          { tripId: "T2", stopId: "TCAR:TARTS0" },
          { tripId: "T3", stopId: "TCAR:TART8" },
          { tripId: "T4", stopId: "TAE:9105" },
          { tripId: "T2", stopId: "TCAR:BOULI1" },
          { tripId: "T5", stopId: "TCAR:BOULI1" },
        ],
      }),
    );

    expect(areas.map((a) => [a.name, a.routeIds])).toEqual([
      ["Boulingrin", ["TCAR:01", "TCAR:20"]],
      ["Théâtre des Arts", ["TAE:F9", "TCAR:01", "TCAR:90"]],
    ]);
  });

  it("donne à chaque zone la commune où se trouve sa position", () => {
    const rouen = { code: "76540", name: "Rouen" };
    const areas = buildStopAreas(
      sources({
        stops: [
          gtfsStopArea("TCAR:ST:TARTS", "Théâtre des Arts", 49.4395, 1.0898),
          gtfsStopArea("TCAR:ST:LOIN", "Hors réseau", 48.85, 2.35),
        ],
        communeAt: (lat, lon) => (lat === 49.4395 && lon === 1.0898 ? rouen : null),
      }),
    );

    expect(areas.map((a) => [a.name, a.commune])).toEqual([
      ["Hors réseau", null],
      ["Théâtre des Arts", rouen],
    ]);
  });
});
