import { describe, expect, it } from "vitest";
import { chooseStrategy, type RoutedRequest } from "./routing.ts";

const ORIGIN = "https://rouen-bus.example";
const PRECACHED = new Set(["/index.html", "/assets/index-abc.js", "/manifest.webmanifest"]);

function strategy(path: string, mode: RequestMode = "cors", method = "GET") {
  const request: RoutedRequest = { url: new URL(path, ORIGIN).href, method, mode };
  return chooseStrategy(request, ORIGIN, PRECACHED);
}

describe("chooseStrategy", () => {
  it.each(["/", "/recherche", "/ligne/tcar-91", "/arret/tcar-st-tarts", "/inconnu", "/apiculture"])(
    "sert le shell à la navigation vers %s",
    (path) => {
      expect(strategy(path, "navigate")).toBe("shell");
    },
  );

  it("garde la requête de la navigation pour le shell", () => {
    expect(strategy("/recherche?q=gare", "navigate")).toBe("shell");
  });

  it.each(["/api", "/api/stops/tcar-st-tarts/realtime"])(
    "n'intercepte jamais le temps réel %s, même en navigation",
    (path) => {
      expect(strategy(path)).toBe("pass");
      expect(strategy(path, "navigate")).toBe("pass");
    },
  );

  it.each(["/data/search-index.json", "/data/departures/tcar-st-tarts.json"])(
    "passe %s par le réseau d'abord",
    (path) => {
      expect(strategy(path)).toBe("network-first");
      expect(strategy(path, "navigate")).toBe("network-first");
    },
  );

  it("sert un fichier précaché depuis le cache", () => {
    expect(strategy("/assets/index-abc.js")).toBe("cache-first");
    expect(strategy("/manifest.webmanifest")).toBe("cache-first");
  });

  it.each(["/assets/index-ancien.js", "/design.html", "/og-image.png", "/sw.js"])(
    "laisse au réseau la navigation vers %s, qui n'est pas une route",
    (path) => {
      expect(strategy(path, "navigate")).toBe("pass");
    },
  );

  it("laisse au réseau un fichier non précaché", () => {
    expect(strategy("/og-image.png")).toBe("pass");
  });

  it("laisse passer les autres origines", () => {
    const request: RoutedRequest = {
      url: "https://tiles.example/assets/index-abc.js",
      method: "GET",
      mode: "cors",
    };
    expect(chooseStrategy(request, ORIGIN, PRECACHED)).toBe("pass");
  });

  it("laisse passer les requêtes autres que GET", () => {
    expect(strategy("/data/meta.json", "cors", "POST")).toBe("pass");
    expect(strategy("/", "navigate", "POST")).toBe("pass");
  });
});
