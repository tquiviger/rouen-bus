import { describe, expect, it, vi } from "vitest";
import { ACTIVE_POINTER_CACHE, offlineCopyCacheName } from "../offline/copyCaches.ts";
import { cacheFirst, precacheShell, serveShell, staleShellCaches } from "./shell.ts";

const ORIGIN = "https://rouen-bus.example";

/**
 * Cache Storage pour une seule origine. Les entrées y ont été stockées sans requête ni en-tête
 * Origin, sous `Vary: Origin`.
 */
function fakeCache(entries: Record<string, string>): Pick<Cache, "match"> {
  return {
    match: async (request: RequestInfo | URL, options?: CacheQueryOptions) => {
      const varies = request instanceof Request && request.headers.has("Origin");
      if (varies && !options?.ignoreVary) return undefined;
      const url = new URL(request instanceof Request ? request.url : request, ORIGIN);
      if (url.search && !options?.ignoreSearch) return undefined;
      const body = entries[url.pathname];
      return body === undefined ? undefined : new Response(body);
    },
  };
}

describe("staleShellCaches", () => {
  it("garde le shell courant, la copie hors ligne et son pointeur", () => {
    expect(
      staleShellCaches(
        [
          "rouen-bus-shell-ancien",
          "rouen-bus-shell-courant",
          "rouen-bus-shell-plus-ancien",
          offlineCopyCacheName("2026-12-08T05:00:00.000Z"),
          ACTIVE_POINTER_CACHE,
          "autre",
        ],
        "rouen-bus-shell-courant",
      ),
    ).toEqual(["rouen-bus-shell-ancien", "rouen-bus-shell-plus-ancien"]);
  });
});

describe("precacheShell", () => {
  it("revalide chaque fichier auprès du serveur", async () => {
    const addAll = vi.fn(async (_requests: RequestInfo[]) => {});
    await precacheShell(
      { addAll },
      { cacheName: "rouen-bus-shell-x", urls: ["/index.html", "/assets/index-abc.js"] },
      ORIGIN,
    );
    const requests = addAll.mock.calls[0]?.[0] as Request[];
    expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
      "/index.html",
      "/assets/index-abc.js",
    ]);
    expect(requests.every((request) => request.cache === "no-cache")).toBe(true);
  });
});

describe("serveShell", () => {
  it("sert index.html précaché quelle que soit la route", async () => {
    const fetch = vi.fn<(request: Request) => Promise<Response>>();
    const response = await serveShell(
      new Request(`${ORIGIN}/arret/tcar-st-tarts`),
      fakeCache({ "/index.html": "<html>shell</html>" }),
      fetch,
    );
    expect(await response.text()).toBe("<html>shell</html>");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("passe par le réseau quand le shell n'est pas précaché", async () => {
    const response = await serveShell(
      new Request(`${ORIGIN}/recherche`),
      fakeCache({}),
      async () => new Response("réseau"),
    );
    expect(await response.text()).toBe("réseau");
  });
});

describe("cacheFirst", () => {
  it("sert le fichier précaché, sinon le réseau", async () => {
    const cache = fakeCache({ "/assets/index-abc.js": "précaché" });
    const network = async () => new Response("réseau");
    const hit = await cacheFirst(new Request(`${ORIGIN}/assets/index-abc.js`), cache, network);
    const miss = await cacheFirst(new Request(`${ORIGIN}/assets/autre.js`), cache, network);
    expect(await hit.text()).toBe("précaché");
    expect(await miss.text()).toBe("réseau");
  });

  it("sert depuis le cache un fichier précaché demandé avec une requête", async () => {
    const cache = fakeCache({ "/manifest.webmanifest": "précaché" });
    const request = new Request(`${ORIGIN}/manifest.webmanifest?v=2`);
    const response = await cacheFirst(request, cache, async () => new Response("réseau"));
    expect(await response.text()).toBe("précaché");
  });

  it("sert depuis le cache un script crossorigin malgré Vary: Origin", async () => {
    const cache = fakeCache({ "/assets/index-abc.js": "précaché" });
    const request = new Request(`${ORIGIN}/assets/index-abc.js`, { headers: { Origin: ORIGIN } });
    const response = await cacheFirst(request, cache, async () => new Response("réseau"));
    expect(await response.text()).toBe("précaché");
  });
});
