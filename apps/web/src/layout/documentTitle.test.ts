import { describe, expect, it } from "vitest";
import type { Route } from "../router/routes.ts";
import { documentTitle, markNotFound } from "./documentTitle.ts";

describe("documentTitle", () => {
  it.each<[Route, string]>([
    [{ name: "home" }, "Rouen Bus"],
    [{ name: "search" }, "Recherche · Rouen Bus"],
    [{ name: "line", lineId: "tcar-91" }, "Ligne · Rouen Bus"],
    [{ name: "stop", stopAreaId: "tcar-st-tarts" }, "Arrêt · Rouen Bus"],
    [{ name: "notFound" }, "Introuvable · Rouen Bus"],
  ])("titre l'onglet de %o", (route, expected) => {
    expect(documentTitle(route)).toBe(expected);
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

    expect(fakeDocument.title).toBe("Introuvable · Rouen Bus");
    expect(head).toEqual([expect.objectContaining({ name: "robots", content: "noindex" })]);
    restore();
    expect(head).toEqual([]);
  });
});
