import type { Stop } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { buildStopAreas, type StopAreaSources } from "./stop-areas.ts";

function gtfsStopArea(stopId: string, name: string, lat: number, lon: number): Stop {
  return { stopId, name, lat, lon, locationType: 1, parentStation: null };
}

function platform(stopId: string, parentStation: string | null, lat = 49.44, lon = 1.09): Stop {
  return { stopId, name: stopId, lat, lon, locationType: 0, parentStation };
}

/** Zone d'arrêt GTFS avec un quai, pour les tests où les quais ne comptent pas. */
function zone(stopId: string, name: string, lat: number, lon: number): Stop[] {
  return [gtfsStopArea(stopId, name, lat, lon), platform(`${stopId}/1`, stopId, lat, lon)];
}

function sources(overrides: Partial<StopAreaSources>): StopAreaSources {
  return { stops: [], trips: [], stopTimes: [], communeAt: () => null, ...overrides };
}

describe("buildStopAreas", () => {
  it("rattache chaque quai à sa zone d'arrêt", async () => {
    const areas = await buildStopAreas(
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

  it("ignore une zone d'arrêt GTFS sans quai", async () => {
    // Sans quai, la zone de TCAR prendrait le nom et l'identifiant de la zone fusionnée.
    const areas = await buildStopAreas(
      sources({
        stops: [
          gtfsStopArea("TCAR:ST:VIDE", "Fonck", 49.4, 1.05),
          ...zone("TAE:ST:FONCK", "Fonck", 49.4, 1.05001),
        ],
      }),
    );

    expect(areas.map((a) => a.id)).toEqual(["tae-st-fonck"]);
  });

  it("donne à chaque zone un identifiant d'URL dérivé de son stop_id", async () => {
    const areas = await buildStopAreas(
      sources({ stops: zone("TCAR:ST:TARTS", "Théâtre des Arts", 49.4395, 1.0898) }),
    );

    expect(areas.map((a) => a.id)).toEqual(["tcar-st-tarts"]);
  });

  it("retire les tirets en début et en fin d'identifiant", async () => {
    const areas = await buildStopAreas(sources({ stops: zone(":ST:ABC:", "Lieu", 49.4, 1.0) }));

    expect(areas.map((a) => a.id)).toEqual(["st-abc"]);
  });

  it("départage deux zones qui donneraient le même identifiant, sans échouer", async () => {
    const areas = await buildStopAreas(
      sources({
        stops: [
          ...zone("TCAR:ST:A:B", "Lieu B", 49.5, 1.1),
          ...zone("TCAR:ST:A-B", "Lieu A", 49.4, 1.0),
        ],
      }),
    );

    const ids = areas.map((a) => a.id);
    // Le premier stop_id dans l'ordre lexicographique garde l'identifiant simple.
    expect(areas.find((a) => a.name === "Lieu A")?.id).toBe("tcar-st-a-b");
    expect(areas.find((a) => a.name === "Lieu B")?.id).toMatch(/^tcar-st-a-b-[0-9a-f]{6}$/);
    expect(new Set(ids).size).toBe(2);
  });

  it("fait d'un quai sans zone d'arrêt sa propre zone", async () => {
    const areas = await buildStopAreas(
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

  it("classe après les exploitants connus un stop_id sans préfixe d'exploitant", async () => {
    const areas = await buildStopAreas(
      sources({
        stops: [
          ...zone("TCARX", "Fonck", 49.4, 1.05),
          ...zone("TNI:ST:FONCK", "Fonck", 49.4, 1.05),
        ],
      }),
    );

    expect(areas.map((a) => a.id)).toEqual(["tni-st-fonck"]);
  });

  it("fusionne les zones homonymes d'exploitants différents, sans absorber la zone voisine", async () => {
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

    const areas = await buildStopAreas(sources({ stops }));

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

  it("compare les noms sans casse, accents ni ponctuation", async () => {
    const areas = await buildStopAreas(
      sources({
        stops: [
          ...zone("TCAR:ST:GUYNE", "Rond-point Guynemer", 49.4006, 1.0551),
          ...zone("TAE:ST:RPGUYNEMER", "Rond-Point  Guynémer", 49.4007, 1.0552),
        ],
      }),
    );

    expect(areas.map((a) => [a.id, a.name])).toEqual([["tcar-st-guyne", "Rond-point Guynemer"]]);
  });

  it("garde séparées les zones homonymes éloignées", async () => {
    const areas = await buildStopAreas(
      sources({
        stops: [
          ...zone("TCAR:ST:CHARC", "Collège Charcot", 49.4196, 1.0607),
          ...zone("TCAR:ST:TRCHA", "Collège Charcot", 49.4856, 0.7782),
        ],
      }),
    );

    expect(areas.map((a) => a.id)).toEqual(["tcar-st-charc", "tcar-st-trcha"]);
  });

  it("fusionne deux zones quasi confondues même si leurs noms diffèrent", async () => {
    // Coordonnées réelles : 4 m d'écart.
    const areas = await buildStopAreas(
      sources({
        stops: [
          ...zone("TAE:ST:CIMETIEREJEANJAURES", "Cimetiere J. Jaures", 49.3497, 1.0961),
          ...zone("TCAR:ST:CIMJJ", "Cimetière Jean Jaurès", 49.34973, 1.09604),
        ],
      }),
    );

    expect(areas.map((a) => [a.id, a.name])).toEqual([["tcar-st-cimjj", "Cimetière Jean Jaurès"]]);
  });

  it("préfère TCAR, puis TAE, puis TNI pour représenter une zone fusionnée", async () => {
    const areas = await buildStopAreas(
      sources({
        stops: [
          ...zone("TNI:ST:11957", "DUCLAIR Eglise", 49.4826, 0.8758),
          ...zone("TAE:ST:EGLISE", "Église", 49.4826, 0.8758),
        ],
      }),
    );

    expect(areas.map((a) => [a.id, a.name])).toEqual([["tae-st-eglise", "Église"]]);
  });

  it("compare chaque zone à la zone de référence du groupe, pas de proche en proche", async () => {
    // Trois « Champ de Foire » alignés à environ 200 m d'écart : C est à 400 m de A.
    const areas = await buildStopAreas(
      sources({
        stops: [
          ...zone("TAE:ST:CHAMPDEFOIRESCO", "Champ de Foire", 49.29, 1.0118),
          ...zone("TAE:ST:CHAMPDEFOIREF9", "Champ de Foire", 49.29, 1.009),
          ...zone("TAE:ST:CHAMPDEFOIRE", "Champ de Foire", 49.29, 1.0063),
        ],
      }),
    );

    // A, plus petit stop_id, est la référence : B la rejoint, C reste à part.
    expect(areas.map((a) => [a.id, a.platformIds])).toEqual([
      ["tae-st-champdefoire", ["TAE:ST:CHAMPDEFOIRE/1", "TAE:ST:CHAMPDEFOIREF9/1"]],
      ["tae-st-champdefoiresco", ["TAE:ST:CHAMPDEFOIRESCO/1"]],
    ]);
  });

  it("ne chaîne pas des zones proches le long d'une avenue", async () => {
    // Quatre zones de noms différents, espacées de 15 m environ.
    const areas = await buildStopAreas(
      sources({
        stops: [
          ...zone("TCAR:ST:A", "Avenue A", 49.4, 1.0),
          ...zone("TCAR:ST:B", "Avenue B", 49.4, 1.0002),
          ...zone("TCAR:ST:C", "Avenue C", 49.4, 1.0004),
          ...zone("TCAR:ST:D", "Avenue D", 49.4, 1.0006),
        ],
      }),
    );

    expect(areas.map((a) => a.platformIds)).toEqual([
      ["TCAR:ST:A/1", "TCAR:ST:B/1"],
      ["TCAR:ST:C/1", "TCAR:ST:D/1"],
    ]);
  });

  it("liste les lignes desservies par les quais de chaque zone, tous exploitants confondus", async () => {
    const areas = await buildStopAreas(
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

  it("lit les horaires depuis un flux asynchrone", async () => {
    async function* stopTimes() {
      yield { tripId: "T1", stopId: "TCAR:BOULI1" };
    }
    const areas = await buildStopAreas(
      sources({
        stops: [
          gtfsStopArea("TCAR:ST:BOULI", "Boulingrin", 49.4467, 1.1037),
          platform("TCAR:BOULI1", "TCAR:ST:BOULI"),
        ],
        trips: [{ tripId: "T1", routeId: "TCAR:20" }],
        stopTimes: stopTimes(),
      }),
    );

    expect(areas.map((a) => a.routeIds)).toEqual([["TCAR:20"]]);
  });

  it("donne à chaque zone la commune où se trouve sa position", async () => {
    const rouen = { code: "76540", name: "Rouen" };
    const areas = await buildStopAreas(
      sources({
        stops: [
          ...zone("TCAR:ST:TARTS", "Théâtre des Arts", 49.4395, 1.0898),
          ...zone("TCAR:ST:LOIN", "Hors réseau", 48.85, 2.35),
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
