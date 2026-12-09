import type { Line, SearchIndex, SearchStopArea } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { findNearby, formatDistance } from "./nearbyStopAreas.ts";

const origin = { lat: 49.44, lon: 1.09 };
/** Degrés de latitude pour un nombre de mètres vers le nord : 1° ≈ 111 195 m. */
const north = (meters: number) => meters / 111_194.93;

const line = (id: string, shortName: string): Line => ({
  id,
  shortName,
  longName: `Ligne ${shortName}`,
  color: "#123E8B",
  textColor: "#FFFFFF",
  mode: "bus",
});

function area(id: string, metersNorth: number, name = id, lines: number[] = [0]): SearchStopArea {
  return {
    id,
    name,
    commune: "Rouen",
    lines,
    lat: origin.lat + north(metersNorth),
    lon: origin.lon,
  };
}

function index(stopAreas: SearchStopArea[]): SearchIndex {
  return { lines: [line("tcar-10", "10"), line("tcar-01", "F1")], stopAreas };
}

const ids = (result: ReturnType<typeof findNearby>) =>
  result.kind === "outside" ? [] : result.stopAreas.map((nearby) => nearby.stopArea.id);

describe("findNearby", () => {
  it("trie les zones d'arrêt de la plus proche à la plus éloignée, avec leur distance", () => {
    const result = findNearby(index([area("c", 600), area("a", 100), area("b", 300)]), origin);
    expect(result.kind).toBe("nearby");
    expect(ids(result)).toEqual(["a", "b", "c"]);
    expect(result.kind !== "outside" && result.stopAreas[0]?.distance).toBeCloseTo(100, 0);
  });

  it("garde au plus cinq zones d'arrêt", () => {
    const areas = [700, 100, 600, 200, 500, 300, 400].map((m) => area(`z${m}`, m));
    expect(ids(findNearby(index(areas), origin))).toEqual(["z100", "z200", "z300", "z400", "z500"]);
  });

  it("écarte les zones à plus de 1 km", () => {
    const result = findNearby(index([area("pres", 990), area("loin", 1_010)]), origin);
    expect(result.kind).toBe("nearby");
    expect(ids(result)).toEqual(["pres"]);
  });

  it("à égalité de distance, classe par nom", () => {
    const result = findNearby(
      index([area("z1", 200, "Mairie"), area("z2", 200, "Gare"), area("z3", 200, "École")]),
      origin,
    );
    expect(ids(result)).toEqual(["z3", "z2", "z1"]);
  });

  it("sans zone à 1 km, rend la plus proche jusqu'à 5 km, marquée comme telle", () => {
    const result = findNearby(index([area("loin", 4_000), area("moins-loin", 2_500)]), origin);
    expect(result.kind).toBe("nearest");
    expect(ids(result)).toEqual(["moins-loin"]);
  });

  it("au-delà de 5 km, tient l'usager pour hors du réseau", () => {
    expect(findNearby(index([area("bout", 5_100)]), origin)).toEqual({ kind: "outside" });
    expect(findNearby(index([]), origin)).toEqual({ kind: "outside" });
  });

  it("joint les lignes desservies, dans l'ordre de l'index", () => {
    const result = findNearby(index([area("a", 100, "A", [0, 1])]), origin);
    expect(
      result.kind === "outside" ? [] : result.stopAreas[0]?.lines.map((l) => l.shortName),
    ).toEqual(["10", "F1"]);
  });
});

describe("formatDistance", () => {
  it.each([
    [0, "0 m"],
    [243, "240 m"],
    [245, "250 m"],
    [994, "990 m"],
    [996, "1 km"],
    [1_000, "1 km"],
    [1_260, "1,3 km"],
    [4_049, "4 km"],
  ])("%d m s'affiche « %s »", (meters, expected) => {
    expect(formatDistance(meters)).toBe(expected);
  });
});
