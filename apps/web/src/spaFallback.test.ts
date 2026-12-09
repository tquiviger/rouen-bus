import { describe, expect, it } from "vitest";
import vercel from "../../../vercel.json" with { type: "json" };

// La source est au format path-to-regexp de Vercel. Avec un seul groupe sans nom,
// elle se lit comme une expression régulière ancrée.
const [rewrite] = vercel.rewrites;
const fallback = new RegExp(`^${rewrite?.source}$`);

describe("repli SPA de vercel.json", () => {
  it("sert index.html", () => {
    expect(rewrite?.destination).toBe("/index.html");
  });

  it.each([
    "/",
    "/recherche",
    "/a-proximite",
    "/ligne/tcar-91",
    "/arret/tcar-st-tarts",
    "/inconnu",
    "/apiculture",
  ])("renvoie %s au front", (path) => {
    expect(fallback.test(path)).toBe(true);
  });

  it.each([
    "/api",
    "/api/",
    "/api/passages",
    "/data/arrets/absent.json",
    "/assets/index-ancien.js",
    "/favicon.ico",
    "/design.html",
  ])("laisse %s en 404 s'il n'existe pas", (path) => {
    expect(fallback.test(path)).toBe(false);
  });
});
