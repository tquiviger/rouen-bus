import { describe, expect, it, vi } from "vitest";
import type { DirectionFavourite, StopFavourite } from "../favourites/favouritesStore.ts";
import { OFFLINE_COPY_HEADER } from "../sw/networkFirst.ts";
import { ACTIVE_POINTER_CACHE, ACTIVE_POINTER_URL, offlineCopyCacheName } from "./copyCaches.ts";
import { fakeCaches } from "./fakeCaches.ts";
import {
  offlineCopyUrls,
  requestPersistentStorage,
  serialized,
  syncOfflineCopy,
  withSyncLock,
} from "./offlineCopy.ts";

const OLD = "2026-12-07T04:00:00.000Z";
const NEW = "2026-12-08T04:00:00.000Z";
const NEXT = "2026-12-09T04:00:00.000Z";
const OLD_COPY = offlineCopyCacheName(OLD);
const NEW_COPY = offlineCopyCacheName(NEW);

const stop = (stopAreaId: string): StopFavourite => ({ kind: "stop", stopAreaId, stopName: "" });
const direction = (stopAreaId: string, lineId: string): DirectionFavourite => ({
  kind: "direction",
  stopAreaId,
  stopName: "",
  lineId,
  lineName: "",
  direction: 0,
  label: "",
});

const BASE = ["/data/meta.json", "/data/search-index.json", "/data/service-dates.json"];
const pointTo = (name: string) => ({ [ACTIVE_POINTER_CACHE]: { [ACTIVE_POINTER_URL]: name } });
const metaBody = (generatedAt: string) => JSON.stringify({ generatedAt, validity: null });

type Network = (url: string) => Promise<Response>;

/**
 * Réseau : `meta.json` daté de `generatedAt` (ou des dates successives d'un tableau, une par
 * appel), les autres fichiers répondent `<chemin>@<date>`.
 */
function network(
  generatedAt: string | readonly string[],
  overrides: Record<string, () => Promise<Response>> = {},
): Network {
  const dates = typeof generatedAt === "string" ? [generatedAt] : [...generatedAt];
  let metaCalls = 0;
  return async (url) => {
    const override = overrides[url];
    if (override) return override();
    const date = dates[0] ?? "";
    if (url === "/data/meta.json") {
      const current = dates[Math.min(metaCalls++, dates.length - 1)] ?? "";
      return new Response(metaBody(current));
    }
    return new Response(`${url}@${date}`);
  };
}

const copyOf = (generatedAt: string, paths: readonly string[]) =>
  Object.fromEntries(
    paths.map((path) => [
      path,
      path === "/data/meta.json" ? metaBody(generatedAt) : `${path}@${generatedAt}`,
    ]),
  );

const failing = () => Promise.reject(new TypeError("Failed to fetch"));
const notFound = async () => new Response("", { status: 404 });

/** Ancienne copie active avec un favori d'arrêt `a`. */
const oldActive = () => ({
  [OLD_COPY]: copyOf(OLD, ["/data/departures/a.json", ...BASE]),
  ...pointTo(OLD_COPY),
});

describe("offlineCopyUrls", () => {
  it("garde de quoi ouvrir l'app et chercher, même sans favori", () => {
    expect(offlineCopyUrls([])).toEqual(BASE);
  });

  it("ajoute les départs de chaque zone d'arrêt et la ligne des favoris par sens, sans doublon", () => {
    expect(
      offlineCopyUrls([
        stop("tcar-st-tarts"),
        direction("tcar-st-tarts", "tcar-90"),
        direction("tcar-boulingrin", "tcar-90"),
      ]),
    ).toEqual([
      "/data/departures/tcar-boulingrin.json",
      "/data/departures/tcar-st-tarts.json",
      "/data/lines/tcar-90.json",
      ...BASE,
    ]);
  });

  it("ne garde pas la ligne d'un favori d'arrêt", () => {
    expect(offlineCopyUrls([stop("tcar-st-tarts")])).not.toContain("/data/lines/tcar-90.json");
  });
});

describe("syncOfflineCopy", () => {
  it("remplit une première copie nommée d'après la date des données, puis la rend active", async () => {
    const { caches, contents } = fakeCaches();
    const outcome = await syncOfflineCopy([direction("a", "l1")], { caches, fetch: network(NEW) });
    expect(outcome).toMatchObject({ status: "synced", added: 5, removed: 0 });
    expect(contents()).toEqual({
      [NEW_COPY]: copyOf(NEW, ["/data/departures/a.json", "/data/lines/l1.json", ...BASE]),
      ...pointTo(NEW_COPY),
    });
  });

  it("écrit meta.json en dernier dans la copie, puis le pointeur", async () => {
    const { caches, puts } = fakeCaches();
    await syncOfflineCopy([stop("a")], { caches, fetch: network(NEW) });
    expect(puts.slice(-2)).toEqual(["/data/meta.json", ACTIVE_POINTER_URL]);
  });

  it("même date : n'ajoute que le favori ajouté, sans retélécharger le reste", async () => {
    const { caches, contents } = fakeCaches({
      [NEW_COPY]: copyOf(NEW, BASE),
      ...pointTo(NEW_COPY),
    });
    const fetch = vi.fn(network(NEW));
    await syncOfflineCopy([stop("a")], { caches, fetch });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "/data/meta.json",
      "/data/departures/a.json",
      "/data/meta.json",
    ]);
    expect(Object.keys(contents()[NEW_COPY] ?? {})).toContain("/data/departures/a.json");
  });

  it("même date : supprime les fichiers d'un favori retiré", async () => {
    const { caches, contents } = fakeCaches({
      [NEW_COPY]: copyOf(NEW, ["/data/departures/a.json", "/data/lines/l1.json", ...BASE]),
      ...pointTo(NEW_COPY),
    });
    const outcome = await syncOfflineCopy([], { caches, fetch: network(NEW) });
    expect(outcome).toMatchObject({ status: "synced", added: 0, removed: 2 });
    expect(contents()).toEqual({ [NEW_COPY]: copyOf(NEW, BASE), ...pointTo(NEW_COPY) });
  });

  it("nouvelle date : remplace la copie d'un bloc", async () => {
    const { caches, contents } = fakeCaches(oldActive());
    await syncOfflineCopy([stop("a")], { caches, fetch: network(NEW) });
    expect(contents()).toEqual({
      [NEW_COPY]: copyOf(NEW, ["/data/departures/a.json", ...BASE]),
      ...pointTo(NEW_COPY),
    });
  });

  it("nouvelle date : un échec en cours de route garde l'ancienne copie intacte", async () => {
    const { caches, contents } = fakeCaches(oldActive());
    const outcome = await syncOfflineCopy([stop("a")], {
      caches,
      fetch: network(NEW, { "/data/search-index.json": failing }),
    });
    expect(outcome.status).toBe("failed");
    expect(contents()).toEqual(oldActive());
  });

  it("nouvelle date : un quota dépassé garde l'ancienne copie intacte", async () => {
    const { caches, contents } = fakeCaches(oldActive(), 7);
    const outcome = await syncOfflineCopy([stop("a")], { caches, fetch: network(NEW) });
    expect(outcome).toMatchObject({ status: "failed" });
    expect((outcome as { error: DOMException }).error.name).toBe("QuotaExceededError");
    expect(contents()).toEqual(oldActive());
  });

  it("un échec ne supprime jamais la copie active, même de la même date", async () => {
    // Un autre onglet vient de rendre NEW active : cet échec ne doit pas l'effacer.
    const active = { [NEW_COPY]: copyOf(NEW, BASE), ...pointTo(NEW_COPY) };
    const { caches, contents } = fakeCaches(active);
    const outcome = await syncOfflineCopy([stop("b")], {
      caches,
      fetch: network(NEW, { "/data/departures/b.json": failing }),
    });
    expect(outcome.status).toBe("failed");
    expect(contents()).toEqual(active);
  });

  it("n'enregistre jamais une réponse venue de la copie elle-même", async () => {
    const { caches, contents } = fakeCaches(oldActive());
    const outcome = await syncOfflineCopy([stop("a")], {
      caches,
      fetch: network(NEW, {
        "/data/departures/a.json": async () =>
          new Response("vieux", { headers: { [OFFLINE_COPY_HEADER]: "1" } }),
      }),
    });
    expect(outcome.status).toBe("failed");
    expect(contents()).toEqual(oldActive());
  });

  it("sans meta.json du réseau, ne touche à rien", async () => {
    const { caches, contents } = fakeCaches(oldActive());
    const fromCopy = async () =>
      new Response(metaBody(OLD), { headers: { [OFFLINE_COPY_HEADER]: "1" } });
    for (const fetch of [
      failing,
      fromCopy,
      notFound,
      async () => new Response("erreur", { status: 500 }),
    ]) {
      expect(await syncOfflineCopy([], { caches, fetch })).toEqual({ status: "unavailable" });
    }
    expect(contents()).toEqual(oldActive());
  });

  it("ignore le favori d'une zone d'arrêt ou d'une ligne disparue des nouvelles données", async () => {
    const { caches, contents } = fakeCaches();
    const outcome = await syncOfflineCopy([stop("disparue"), direction("a", "disparue")], {
      caches,
      fetch: network(NEW, {
        "/data/departures/disparue.json": notFound,
        "/data/lines/disparue.json": notFound,
      }),
    });
    expect(outcome.status).toBe("synced");
    expect(Object.keys(contents()[NEW_COPY] ?? {})).toEqual(["/data/departures/a.json", ...BASE]);
  });

  it("un 404 sur l'index de recherche ou les dates de service fait échouer la copie", async () => {
    for (const file of ["/data/search-index.json", "/data/service-dates.json"]) {
      const { caches, contents } = fakeCaches(oldActive());
      const outcome = await syncOfflineCopy([stop("a")], {
        caches,
        fetch: network(NEW, { [file]: notFound }),
      });
      expect(outcome.status).toBe("failed");
      expect(contents()).toEqual(oldActive());
    }
  });

  it("nouvelle date pendant la synchronisation : échec, l'ancienne copie reste active", async () => {
    const { caches, contents } = fakeCaches(oldActive());
    const outcome = await syncOfflineCopy([stop("a")], {
      caches,
      fetch: network([NEW, NEXT]),
    });
    expect(outcome.status).toBe("failed");
    expect(contents()).toEqual(oldActive());
  });

  it("même date, nouvelle date pendant la synchronisation : retire les fichiers ajoutés", async () => {
    const active = { [NEW_COPY]: copyOf(NEW, BASE), ...pointTo(NEW_COPY) };
    const { caches, contents } = fakeCaches(active);
    const outcome = await syncOfflineCopy([stop("a")], { caches, fetch: network([NEW, NEXT]) });
    expect(outcome.status).toBe("failed");
    expect(contents()).toEqual(active);
  });

  it("ne sert pas et termine une copie laissée incomplète, puis supprime l'ancienne", async () => {
    const { caches, contents } = fakeCaches({
      ...oldActive(),
      [NEW_COPY]: copyOf(NEW, ["/data/search-index.json"]),
    });
    await syncOfflineCopy([stop("a")], { caches, fetch: network(NEW) });
    expect(contents()).toEqual({
      [NEW_COPY]: copyOf(NEW, ["/data/departures/a.json", ...BASE]),
      ...pointTo(NEW_COPY),
    });
  });

  it("ne touche pas aux caches du shell", async () => {
    const { caches, contents } = fakeCaches({ "rouen-bus-shell-abc": { "/index.html": "" } });
    await syncOfflineCopy([], { caches, fetch: network(NEW) });
    expect(contents()["rouen-bus-shell-abc"]).toEqual({ "/index.html": "" });
  });
});

describe("withSyncLock", () => {
  it("passe par le verrou partagé entre onglets quand il existe", async () => {
    const request = vi.fn((_name: string, callback: () => Promise<string>) => callback());
    expect(await withSyncLock({ request }, async () => "fait")).toBe("fait");
    expect(request).toHaveBeenCalledWith("rouen-bus-offline-sync", expect.any(Function));
  });

  it("sans Web Locks, lance la synchronisation directement", async () => {
    expect(await withSyncLock(undefined, async () => "fait")).toBe("fait");
  });
});

describe("serialized", () => {
  it("relance une seule fois après l'exécution en cours, quel que soit le nombre de demandes", async () => {
    const releases: (() => void)[] = [];
    const run = vi.fn(() => new Promise<void>((resolve) => releases.push(resolve)));
    const request = serialized(run);
    request();
    request();
    request();
    expect(run).toHaveBeenCalledTimes(1);
    releases[0]?.();
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2));
    releases[1]?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("continue après un échec", async () => {
    const run = vi.fn(() => Promise.reject(new Error("réseau")));
    const request = serialized(run);
    request();
    await new Promise((resolve) => setTimeout(resolve, 0));
    request();
    expect(run).toHaveBeenCalledTimes(2);
  });
});

describe("requestPersistentStorage", () => {
  const storage = (persisted: boolean) => ({
    persisted: vi.fn(async () => persisted),
    persist: vi.fn(async () => true),
  });

  it("demande le stockage persistant pour l'app installée", async () => {
    const manager = storage(false);
    await requestPersistentStorage({ standalone: true, storage: manager });
    expect(manager.persist).toHaveBeenCalled();
  });

  it("ne demande rien dans un onglet, ni quand c'est déjà accordé", async () => {
    const inTab = storage(false);
    await requestPersistentStorage({ standalone: false, storage: inTab });
    const granted = storage(true);
    await requestPersistentStorage({ standalone: true, storage: granted });
    expect(inTab.persist).not.toHaveBeenCalled();
    expect(granted.persist).not.toHaveBeenCalled();
  });
});
