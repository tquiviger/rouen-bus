import { describe, expect, it } from "vitest";
import type { Route } from "../router/routes.ts";
import { documentTitle, markNotFound, shownTitle } from "./documentTitle.ts";

describe("documentTitle", () => {
  it.each<[Route, string]>([
    [{ name: "home" }, "Rouen Bus"],
    [{ name: "search" }, "Recherche · Rouen Bus"],
    [{ name: "nearby" }, "Arrêts à proximité · Rouen Bus"],
    [{ name: "line", lineId: "tcar-91" }, "Ligne · Rouen Bus"],
    [{ name: "stop", stopAreaId: "tcar-st-tarts" }, "Arrêt · Rouen Bus"],
    [{ name: "notFound" }, "Introuvable · Rouen Bus"],
  ])("titre l'onglet de %o", (route, expected) => {
    expect(documentTitle(route)).toBe(expected);
  });

  it.each<[Route, string, string]>([
    [{ name: "line", lineId: "tcar-90" }, "Métro", "Ligne Métro · Rouen Bus"],
    [
      { name: "stop", stopAreaId: "tcar-st-tarts" },
      "Théâtre des Arts",
      "Théâtre des Arts · Arrêt · Rouen Bus",
    ],
  ])("nomme dans l'onglet la ligne ou l'arrêt affiché (%o)", (route, name, expected) => {
    expect(documentTitle(route, name)).toBe(expected);
  });

  describe("shownTitle", () => {
    const stop: Route = { name: "stop", stopAreaId: "tcar-st-tarts" };

    it("garde le titre générique tant que l'écran n'a rien signalé", () => {
      expect(shownTitle(stop, null)).toBe("Arrêt · Rouen Bus");
    });

    it("prend le titre signalé par l'écran de l'URL courante", () => {
      expect(shownTitle(stop, { route: stop, title: "Théâtre des Arts · Arrêt · Rouen Bus" })).toBe(
        "Théâtre des Arts · Arrêt · Rouen Bus",
      );
    });

    it("ignore le titre signalé pour l'URL précédente, quel que soit l'ordre des effets", () => {
      const previous: Route = { name: "stop", stopAreaId: "tcar-st-tarts" };
      expect(shownTitle(stop, { route: previous, title: "Théâtre des Arts · Arrêt" })).toBe(
        "Arrêt · Rouen Bus",
      );
    });
  });

  it("exclut une page introuvable de l'indexation, le temps de son affichage", () => {
    const head: unknown[] = [];
    const fakeDocument = {
      title: "Ligne · Rouen Bus",
      createElement: () => ({
        name: "",
        content: "",
        remove() {
          head.splice(head.indexOf(this), 1);
        },
      }),
      head: { append: (node: unknown) => head.push(node) },
    };

    const restore = markNotFound(fakeDocument as unknown as Document);

    expect(head).toEqual([expect.objectContaining({ name: "robots", content: "noindex" })]);
    restore();
    expect(head).toEqual([]);
  });
});
