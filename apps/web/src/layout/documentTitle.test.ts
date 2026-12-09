import { describe, expect, it } from "vitest";
import type { Route } from "../router/routes.ts";
import { documentTitle } from "./documentTitle.ts";

describe("documentTitle", () => {
  it.each<[Route, string]>([
    [{ name: "home" }, "Rouen Bus"],
    [{ name: "search" }, "Recherche · Rouen Bus"],
    [{ name: "line", lineId: "tcar-91" }, "Ligne · Rouen Bus"],
    [{ name: "stop", stopAreaId: "tcar-st-tarts" }, "Arrêt · Rouen Bus"],
    [{ name: "notFound" }, "Page introuvable · Rouen Bus"],
  ])("titre l'onglet de %o", (route, expected) => {
    expect(documentTitle(route)).toBe(expected);
  });
});
