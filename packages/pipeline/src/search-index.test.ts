import type { Route, StopArea } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { buildSearchIndex } from "./search-index.ts";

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

function stopArea(id: string, name: string, commune: string | null, routeIds: string[]): StopArea {
  return {
    id,
    name,
    lat: 49.44,
    lon: 1.09,
    commune: commune === null ? null : { code: "76540", name: commune },
    platformIds: [`${id}-1`],
    routeIds,
  };
}

describe("buildSearchIndex", () => {
  it("référence les lignes d'une zone d'arrêt par leur position, dans l'ordre du réseau", () => {
    const index = buildSearchIndex({
      routes: [route("TCAR:10", "10"), route("TCAR:01", "F1"), route("TCAR:90", "Métro", 1)],
      stopAreas: [
        stopArea("tcar-st-tarts", "Théâtre des Arts", "Rouen", ["TCAR:01", "TCAR:10", "TCAR:90"]),
      ],
    });

    expect(index.lines.map((line) => line.shortName)).toEqual(["Métro", "F1", "10"]);
    expect(index.stopAreas).toEqual([
      {
        id: "tcar-st-tarts",
        name: "Théâtre des Arts",
        commune: "Rouen",
        lines: [0, 1, 2],
        lat: 49.44,
        lon: 1.09,
      },
    ]);
  });

  it("garde la position de la zone d'arrêt, arrondie à 5 décimales (environ 1 m)", () => {
    const index = buildSearchIndex({
      routes: [route("TCAR:10", "10")],
      stopAreas: [
        { ...stopArea("tcar-st-gare", "Gare", "Rouen", ["TCAR:10"]), lat: 49.4489649, lon: 1.0954 },
        { ...stopArea("tcar-st-sud", "Sud", "Rouen", ["TCAR:10"]), lat: 49.400004, lon: -0.123456 },
      ],
    });

    expect(index.stopAreas.map(({ lat, lon }) => [lat, lon])).toEqual([
      [49.44896, 1.0954],
      [49.4, -0.12346],
    ]);
  });

  it("garde la commune qui distingue deux zones d'arrêt homonymes", () => {
    const index = buildSearchIndex({
      routes: [route("TCAR:10", "10")],
      stopAreas: [
        stopArea("tcar-st-mairie1", "Mairie", "Rouen", ["TCAR:10"]),
        stopArea("tcar-st-mairie2", "Mairie", "Darnétal", ["TCAR:10"]),
        stopArea("tni-st-mairie", "Mairie", null, ["TCAR:10"]),
      ],
    });

    expect(index.stopAreas.map((area) => area.commune)).toEqual(["Rouen", "Darnétal", null]);
  });

  it("écarte les lignes qui ne desservent aucune zone d'arrêt, et les zones sans ligne", () => {
    const index = buildSearchIndex({
      routes: [route("TCAR:60", "Astuce Pro"), route("TCAR:10", "10")],
      stopAreas: [
        stopArea("tcar-st-depot", "Dépôt", "Rouen", []),
        stopArea("tcar-st-gare", "Gare", "Rouen", ["TCAR:10"]),
      ],
    });

    expect(index.lines.map((line) => line.id)).toEqual(["tcar-10"]);
    expect(index.stopAreas).toEqual([expect.objectContaining({ id: "tcar-st-gare", lines: [0] })]);
  });

  it("attribue les identifiants de ligne sur toutes les lignes, desservies ou non", () => {
    // « TCAR:A-B » garde l'identifiant nu même s'il ne circule plus : sinon l'URL de
    // « TCAR:A:B » changerait au gré de la mise en service de l'autre ligne.
    const index = buildSearchIndex({
      routes: [route("TCAR:A-B", "1"), route("TCAR:A:B", "2")],
      stopAreas: [stopArea("tcar-st-gare", "Gare", "Rouen", ["TCAR:A:B"])],
    });

    expect(index.lines.map((line) => line.id)).toEqual([
      expect.stringMatching(/^tcar-a-b-[0-9a-f]{6}$/),
    ]);
  });

  it("refuse une zone d'arrêt desservie par une ligne inconnue de routes.txt", () => {
    expect(() =>
      buildSearchIndex({
        routes: [],
        stopAreas: [stopArea("tcar-st-gare", "Gare", "Rouen", ["TCAR:404"])],
      }),
    ).toThrow("TCAR:404");
  });
});
