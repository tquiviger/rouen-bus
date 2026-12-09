import type { Line, LineDetails, SearchIndex } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import searchIndex from "../search/searchIndex.fixture.json" with { type: "json" };
import f8 from "./f8.fixture.json" with { type: "json" };
import { directionEnds, nextDirection, stopRows } from "./lineStops.ts";
import metro from "./metro.fixture.json" with { type: "json" };

const metroDetails = metro as unknown as LineDetails;
const f8Details = f8 as unknown as LineDetails;
const linesById = new Map<string, Line>(
  (searchIndex as unknown as SearchIndex).lines.map((line) => [line.id, line]),
);

describe("stopRows", () => {
  it("liste les zones d'arrêt du sens dans l'ordre du parcours", () => {
    const rows = stopRows(metroDetails, 1, linesById);
    expect(rows.map((row) => row.name).slice(0, 3)).toEqual([
      "Technopôle",
      "Maryse Bastié",
      "Le Parc",
    ]);
    expect(rows).toHaveLength(31);
    expect(rows.at(-1)).toMatchObject({
      stopAreaId: "tcar-st-bouli",
      name: "Boulingrin",
      commune: "Rouen",
    });
  });

  it("donne les lignes en correspondance de chaque arrêt, dans l'ordre du réseau", () => {
    const theatre = stopRows(metroDetails, 0, linesById).find(
      (row) => row.name === "Théâtre des Arts",
    );
    expect(theatre?.connections.map((line) => line.shortName)).toEqual([
      "T1",
      "T2",
      "T3",
      "F5",
      "F9",
      "27",
      "33",
    ]);
  });

  it("ignore une correspondance absente de l'index des lignes", () => {
    const withoutT1 = new Map([...linesById].filter(([id]) => id !== "tcar-91"));
    const theatre = stopRows(metroDetails, 0, withoutT1).find(
      (row) => row.name === "Théâtre des Arts",
    );
    expect(theatre?.connections.map((line) => line.shortName)).not.toContain("T1");
  });
});

/** Mentions de tronçon affichées, avec l'arrêt qui les porte. */
function sectionLabels(details: LineDetails, directionIndex: number): [string, string][] {
  return stopRows(details, directionIndex, linesById).flatMap((row) =>
    row.sectionLabel === null ? [] : [[row.name, row.sectionLabel]],
  );
}

describe("mentions de tronçon", () => {
  it("annonce chaque branche d'arrivée à son premier arrêt", () => {
    expect(sectionLabels(metroDetails, 0)).toEqual([
      ["Europe", "Vers Technopôle"],
      ["Avenue de Caen", "Vers Georges Braque"],
    ]);
  });

  it("annonce chaque branche de départ à son premier arrêt", () => {
    expect(sectionLabels(metroDetails, 1)).toEqual([
      ["Technopôle", "Depuis Technopôle"],
      ["Georges Braque", "Depuis Georges Braque"],
    ]);
  });

  it("ne mentionne pas un détour qui ne mène pas à un autre terminus", () => {
    expect(sectionLabels(f8Details, 0)).toEqual([]);
  });
});

describe("directionEnds", () => {
  it("relie les terminus principaux par « ou »", () => {
    expect(directionEnds(metroDetails, 0)).toEqual({
      from: "Boulingrin",
      to: "Technopôle ou Georges Braque",
    });
    expect(directionEnds(metroDetails, 1)).toEqual({
      from: "Technopôle ou Georges Braque",
      to: "Boulingrin",
    });
  });

  it("garde la commune qui distingue deux terminus homonymes", () => {
    const [outbound, inbound] = metroDetails.directions;
    if (!outbound || !inbound) throw new Error("Métro sans ses deux sens");
    const homonyms = outbound.to.map((terminus, index) => ({
      ...terminus,
      name: "Mairie",
      commune: index === 0 ? "Saint-Étienne-du-Rouvray" : "Le Grand-Quevilly",
    }));
    const label = "Mairie (Saint-Étienne-du-Rouvray) ou Mairie (Le Grand-Quevilly)";
    const details: LineDetails = {
      ...metroDetails,
      directions: [
        { ...outbound, to: homonyms, label },
        { ...inbound, from: homonyms },
      ],
    };
    expect(directionEnds(details, 0).to).toBe(label);
    expect(directionEnds(details, 1).from).toBe(label);

    const oneWay = { ...details, directions: details.directions.slice(1) };
    expect(directionEnds(oneWay, 0).from).toBe(label);
  });
});

describe("nextDirection", () => {
  it("passe d'un sens à l'autre", () => {
    expect(nextDirection(metroDetails, 0)).toBe(1);
    expect(nextDirection(metroDetails, 1)).toBe(0);
  });

  it("n'a rien à inverser sur une ligne à un seul sens", () => {
    const oneWay = { ...metroDetails, directions: metroDetails.directions.slice(0, 1) };
    expect(nextDirection(oneWay, 0)).toBeNull();
  });
});

describe("tracé", () => {
  it("s'interrompt avant un arrêt qu'aucun trajet ne relie au précédent", () => {
    const unlinked = (details: LineDetails, directionIndex: number) =>
      stopRows(details, directionIndex, linesById).flatMap((row, index) =>
        index > 0 && !row.linkedToPrevious ? [row.name] : [],
      );
    expect(unlinked(metroDetails, 0)).toEqual(["Avenue de Caen"]);
    expect(unlinked(metroDetails, 1)).toEqual(["Georges Braque"]);
    expect(unlinked(f8Details, 0)).toEqual(["Demi-Lune"]);
  });

  it("marque les terminus des variantes principales", () => {
    const termini = stopRows(metroDetails, 0, linesById).flatMap((row) =>
      row.isTerminus ? [row.name] : [],
    );
    expect(termini).toEqual(["Boulingrin", "Technopôle", "Georges Braque"]);
  });
});
