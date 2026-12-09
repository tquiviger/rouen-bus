import { describe, expect, it } from "vitest";
import { FailedLoad, loadFailure } from "./loadFailure.ts";

describe("cause d'un échec de chargement", () => {
  it("impute à la connexion une requête rejetée par le navigateur", () => {
    expect(loadFailure(new TypeError("Failed to fetch"), true)).toBe("network");
  });

  it("impute à la connexion tout échec quand le navigateur se sait hors ligne", () => {
    expect(loadFailure(new Error("search-index.json : HTTP 503"), false)).toBe("network");
  });

  it("impute au service une réponse en erreur ou illisible", () => {
    expect(loadFailure(new Error("lines/tcar-90.json : HTTP 500"), true)).toBe("server");
    expect(loadFailure(new SyntaxError("Unexpected token <"), true)).toBe("server");
  });

  it("garde la cause d'un échec déjà classé", () => {
    expect(loadFailure(new FailedLoad("network"), true)).toBe("network");
  });
});
