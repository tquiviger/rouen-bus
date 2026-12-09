import type { SearchIndex } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { createNetworkSearch, type SearchResult } from "./networkSearch.ts";
import fixture from "./searchIndex.fixture.json" with { type: "json" };

// Extrait de l'index réel : toutes les lignes, une sélection de zones d'arrêt.
const search = createNetworkSearch(fixture as SearchIndex);

function label(result: SearchResult): string {
  return result.kind === "line"
    ? `ligne ${result.line.shortName}`
    : `${result.stopArea.name} (${result.stopArea.commune})`;
}

const labels = (query: string) => search(query).map(label);

describe("recherche dans le réseau", () => {
  it("trouve une zone d'arrêt sans accents ni majuscules", () => {
    expect(labels("theatre")[0]).toBe("Théâtre des Arts (Rouen)");
  });

  it.each([
    ["F1", "ligne F1"],
    ["f1", "ligne F1"],
    ["T4", "ligne T4"],
    ["t 4", "ligne T4"],
    ["metro", "ligne Métro"],
  ])("met en tête la ligne dont le nom court est « %s »", (query, expected) => {
    expect(labels(query)[0]).toBe(expected);
  });

  it("place la ligne 10 avant les lignes qui commencent par 10", () => {
    expect(labels("10").slice(0, 7)).toEqual([
      "ligne 10",
      "ligne 100",
      "ligne 101",
      "ligne 102",
      "ligne 103",
      "ligne 104",
      "ligne 106",
    ]);
  });

  it.each([
    ["boulingrn", "Boulingrin (Rouen)"],
    ["bouligrin", "Boulingrin (Rouen)"],
    ["boulingirn", "Boulingrin (Rouen)"],
    ["teatre des arts", "Théâtre des Arts (Rouen)"],
  ])("tolère la faute de frappe « %s »", (query, expected) => {
    expect(labels(query)[0]).toBe(expected);
  });

  it("tolère une faute à partir de 5 lettres seulement", () => {
    expect(labels("arst")).not.toContain("Théâtre des Arts (Rouen)");
    expect(labels("theatr des arst")).toEqual([]);
    expect(labels("tehatre")).toContain("Théâtre des Arts (Rouen)");
  });

  it("ne mêle pas de mots proches à un début de mot de 4 lettres", () => {
    expect(labels("mair").every((l) => l.startsWith("Mairie"))).toBe(true);
  });

  it("exige une première lettre juste", () => {
    expect(labels("voulingrin")).toEqual([]);
  });

  it("classe une correspondance exacte avant une faute de frappe", () => {
    const results = labels("mairie");
    expect(results.length).toBeGreaterThan(30);
    expect(results.every((l) => l.startsWith("Mairie"))).toBe(true);
  });

  it("distingue les homonymes par leur commune", () => {
    const charcot = search("college charcot").filter((r) => r.kind === "stopArea");
    expect(charcot.map((r) => r.stopArea.commune).sort()).toEqual(["Le Trait", "Oissel-sur-Seine"]);
  });

  it("cherche aussi dans le nom de la commune", () => {
    expect(labels("mairie elbeuf")[0]).toBe("Mairie d'Elbeuf (Elbeuf)");
    expect(labels("mairie elbeuf")).toContain("Mairie de Caudebec (Caudebec-lès-Elbeuf)");
  });

  it("répond à « saint » pour un arrêt abrégé en « St »", () => {
    expect(labels("mairie saint pierre")[0]).toBe("Mairie de St-Pierre (Saint-Pierre-lès-Elbeuf)");
  });

  it("répond à « st » pour un arrêt écrit « Saint »", () => {
    expect(labels("st sever")).toContain("Place Saint-Sever (Rouen)");
  });

  it("trouve une ligne par le dernier mot de son nom court", () => {
    expect(labels("z2")).toEqual(["ligne Filo'r Z2", "ligne Filo'r Z2"]);
    expect(labels("r")).not.toContain("ligne Filo'r Z2");
  });

  it("ne renvoie rien pour une saisie vide ou sans lettre", () => {
    expect(search("")).toEqual([]);
    expect(search("  - ")).toEqual([]);
  });

  it("garde les deux lignes qui partagent un nom court", () => {
    expect(labels("26").filter((l) => l === "ligne 26")).toHaveLength(2);
  });
});
