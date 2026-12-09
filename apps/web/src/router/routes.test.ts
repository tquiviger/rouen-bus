import { describe, expect, it } from "vitest";
import { type LinkableRoute, parseRoute, type Route, routePath } from "./routes.ts";

describe("parseRoute", () => {
  it.each<[string, Route]>([
    ["/", { name: "home" }],
    ["/recherche", { name: "search" }],
    ["/a-proximite", { name: "nearby" }],
    ["/ligne/tcar-91", { name: "line", lineId: "tcar-91" }],
    ["/arret/tcar-st-tarts", { name: "stop", stopAreaId: "tcar-st-tarts" }],
    ["/ligne/tcar-91/", { name: "line", lineId: "tcar-91" }],
    ["/recherche/", { name: "search" }],
    ["/arret/a%20b", { name: "stop", stopAreaId: "a b" }],
  ])("lit %s", (path, expected) => {
    expect(parseRoute(path)).toEqual(expected);
  });

  it.each([
    "/inconnu",
    "/ligne",
    "/ligne/",
    "/ligne/tcar-91/arrets",
    "/a-proximite/tcar-st-tarts",
    "/arret/%E0%A4%A",
    "//ligne/tcar-91",
  ])("renvoie la page introuvable pour %s", (path) => {
    expect(parseRoute(path)).toEqual({ name: "notFound" });
  });
});

describe("routePath", () => {
  it.each<[LinkableRoute, string]>([
    [{ name: "home" }, "/"],
    [{ name: "search" }, "/recherche"],
    [{ name: "nearby" }, "/a-proximite"],
    [{ name: "line", lineId: "tcar-91" }, "/ligne/tcar-91"],
    [{ name: "stop", stopAreaId: "tcar-st-tarts" }, "/arret/tcar-st-tarts"],
  ])("construit le chemin de %o", (route, expected) => {
    expect(routePath(route)).toBe(expected);
  });

  it("encode un identifiant qui ne serait pas sûr dans une URL, et parseRoute le relit à l'identique", () => {
    const route: LinkableRoute = { name: "stop", stopAreaId: "TNI/Gare SNCF?#" };
    expect(routePath(route)).toBe("/arret/TNI%2FGare%20SNCF%3F%23");
    expect(parseRoute(routePath(route))).toEqual(route);
  });
});
