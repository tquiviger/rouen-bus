import type { StopDepartures } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { createStopAreaFeeds } from "./stopAreaFeeds.ts";
import type { StopData } from "./stopData.ts";
import { StopNotFoundError } from "./stopData.ts";

const data = (stopAreaId: string): StopData => ({
  departures: { stopAreaId, services: [], groups: [] } as StopDepartures,
  serviceDates: {},
});

/** Chargements résolus à la main, sondages et publications journalisés. */
function harness(options: { requireKnown?: boolean } = {}) {
  const loads: { id: string; resolve: () => void; reject: (error: Error) => void }[] = [];
  const log: string[] = [];
  const feeds = createStopAreaFeeds({
    load: (id) =>
      new Promise<StopData>((resolve, reject) => {
        log.push(`load ${id}`);
        loads.push({ id, resolve: () => resolve(data(id)), reject });
      }),
    poll: (id) => {
      log.push(`poll ${id}`);
      return {
        refresh: () => log.push(`refresh ${id}`),
        stop: () => log.push(`stop ${id}`),
      };
    },
    onLoaded: (id, loaded) =>
      log.push(
        `loaded ${id} ${loaded.status === "error" ? `error ${loaded.failure}` : loaded.status}`,
      ),
    onRemoved: (id) => log.push(`removed ${id}`),
    onLoading: (id) => log.push(`loading ${id}`),
    ...options,
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  return { feeds, loads, log, settle };
}

const known = (...ids: string[]) => new Set(ids);

describe("départs et temps réel des zones d'arrêt suivies", () => {
  it("charge chaque zone et ne sonde que celles de l'index", () => {
    const { feeds, log } = harness();

    feeds.sync(["tcar-st-tarts", "tcar-st-disparu"], null);
    expect(log).toEqual(["load tcar-st-tarts", "load tcar-st-disparu"]);

    feeds.sync(["tcar-st-tarts", "tcar-st-disparu"], known("tcar-st-tarts"));
    expect(log.slice(2)).toEqual(["poll tcar-st-tarts", "refresh tcar-st-tarts"]);
  });

  it("sonde dès l'ajout, sans attendre l'index, quand l'index n'est pas requis", () => {
    const { feeds, log } = harness({ requireKnown: false });

    feeds.sync(["tcar-st-tarts"], null);

    expect(log).toEqual(["load tcar-st-tarts", "poll tcar-st-tarts", "refresh tcar-st-tarts"]);
  });

  it("ne republie pas un échec identique à chaque battement", async () => {
    const { feeds, loads, log, settle } = harness();
    feeds.sync(["tcar-st-tarts"], known("tcar-st-tarts"));
    loads[0]?.reject(new Error("HTTP 500"));
    await settle();

    feeds.tick();
    loads[1]?.reject(new Error("HTTP 503"));
    await settle();
    expect(log.filter((line) => line.startsWith("loaded"))).toEqual([
      "loaded tcar-st-tarts error server",
    ]);

    feeds.tick();
    loads[2]?.reject(new TypeError("Failed to fetch"));
    await settle();
    expect(log.at(-1)).toBe("loaded tcar-st-tarts error network");
  });

  it("republie l'échec d'une relance demandée par l'usager", async () => {
    const { feeds, loads, log, settle } = harness();
    feeds.sync(["tcar-st-tarts"], known("tcar-st-tarts"));
    loads[0]?.reject(new Error("HTTP 500"));
    await settle();

    feeds.retry();
    loads[1]?.reject(new Error("HTTP 500"));
    await settle();

    expect(log.at(-1)).toBe("loaded tcar-st-tarts error server");
  });

  it("arrête de sonder une zone dont les départs n'existent plus", async () => {
    const { feeds, loads, log, settle } = harness();
    feeds.sync(["tcar-st-tarts"], known("tcar-st-tarts"));

    loads[0]?.reject(new StopNotFoundError("departures/tcar-st-tarts.json"));
    await settle();

    expect(log).toContain("loaded tcar-st-tarts notFound");
    expect(log.at(-1)).toBe("stop tcar-st-tarts");
    log.length = 0;
    feeds.tick();
    expect(log).toEqual([]);
  });

  it("ne démarre et n'arrête que les zones ajoutées ou retirées", () => {
    const { feeds, log } = harness();
    const index = known("tcar-st-tarts", "tcar-st-bouli", "tcar-st-gare");
    feeds.sync(["tcar-st-tarts", "tcar-st-bouli"], index);
    log.length = 0;

    feeds.sync(["tcar-st-bouli", "tcar-st-gare"], index);

    expect(log).toEqual([
      "stop tcar-st-tarts",
      "removed tcar-st-tarts",
      "load tcar-st-gare",
      "poll tcar-st-gare",
      "refresh tcar-st-gare",
    ]);
  });

  it("remplace toute la liste : les anciennes zones s'arrêtent, leurs réponses tardives sont ignorées", async () => {
    const { feeds, loads, log, settle } = harness();
    const index = known("tcar-st-tarts", "tcar-st-bouli", "tcar-st-gare", "tcar-st-mont");
    feeds.sync(["tcar-st-tarts", "tcar-st-bouli"], index);
    log.length = 0;

    feeds.sync(["tcar-st-gare", "tcar-st-mont"], index);
    loads[0]?.resolve();
    loads[1]?.resolve();
    await settle();

    expect(log).toEqual([
      "stop tcar-st-tarts",
      "removed tcar-st-tarts",
      "stop tcar-st-bouli",
      "removed tcar-st-bouli",
      "load tcar-st-gare",
      "load tcar-st-mont",
      "poll tcar-st-gare",
      "refresh tcar-st-gare",
      "poll tcar-st-mont",
      "refresh tcar-st-mont",
    ]);
    log.length = 0;
    feeds.tick();
    expect(log).toEqual(["refresh tcar-st-gare", "refresh tcar-st-mont"]);
  });

  it("ignore le chargement d'une zone retirée entre-temps", async () => {
    const { feeds, loads, log, settle } = harness();
    feeds.sync(["tcar-st-tarts"], known("tcar-st-tarts"));
    feeds.sync([], known("tcar-st-tarts"));

    loads[0]?.resolve();
    await settle();

    expect(log).not.toContain("loaded tcar-st-tarts ready");
  });

  it("relance à chaque battement le chargement des zones en erreur, et sonde les autres", async () => {
    const { feeds, loads, log, settle } = harness();
    feeds.sync(["tcar-st-tarts", "tcar-st-bouli"], known("tcar-st-tarts", "tcar-st-bouli"));
    loads[0]?.reject(new Error("HTTP 500"));
    loads[1]?.resolve();
    await settle();
    log.length = 0;

    feeds.tick();

    expect(log).toEqual(["load tcar-st-tarts", "refresh tcar-st-tarts", "refresh tcar-st-bouli"]);
    loads[2]?.resolve();
    await settle();
    expect(log.at(-1)).toBe("loaded tcar-st-tarts ready");
  });

  it("distingue une coupure de connexion d'une erreur du service", async () => {
    const { feeds, loads, log, settle } = harness();
    feeds.sync(["tcar-st-tarts", "tcar-st-bouli"], known("tcar-st-tarts", "tcar-st-bouli"));
    loads[0]?.reject(new TypeError("Failed to fetch"));
    loads[1]?.reject(new Error("HTTP 500"));
    await settle();

    expect(log).toContain("loaded tcar-st-tarts error network");
    expect(log).toContain("loaded tcar-st-bouli error server");
  });

  it("relance sur demande les seuls chargements en erreur, sans sonder", async () => {
    const { feeds, loads, log, settle } = harness();
    feeds.sync(["tcar-st-tarts", "tcar-st-bouli"], known("tcar-st-tarts", "tcar-st-bouli"));
    loads[0]?.reject(new Error("HTTP 500"));
    loads[1]?.resolve();
    await settle();
    log.length = 0;

    feeds.retry();

    expect(log).toEqual(["loading tcar-st-tarts", "load tcar-st-tarts"]);
  });

  it("accepte un identifiant de zone contenant une espace", () => {
    const { feeds, log } = harness();

    feeds.sync(["tcar-st une zone"], known("tcar-st une zone"));

    expect(log).toEqual([
      "load tcar-st une zone",
      "poll tcar-st une zone",
      "refresh tcar-st une zone",
    ]);
  });

  it("arrête tous les sondages et ignore les chargements en cours une fois arrêté", async () => {
    const { feeds, loads, log, settle } = harness();
    feeds.sync(["tcar-st-tarts"], known("tcar-st-tarts"));

    feeds.stop();
    loads[0]?.resolve();
    await settle();

    expect(log).toContain("stop tcar-st-tarts");
    expect(log).not.toContain("loaded tcar-st-tarts ready");
  });
});
