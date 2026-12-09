import type { SearchIndex } from "@rouen-bus/core";
import { describe, expect, it, vi } from "vitest";
import fixture from "./searchIndex.fixture.json" with { type: "json" };
import { createSearchIndexLoader } from "./searchIndexLoader.ts";

const index = fixture as SearchIndex;

describe("chargement de l'index de recherche", () => {
  it("ne télécharge l'index qu'une fois, quel que soit le nombre de demandes", async () => {
    const fetchIndex = vi.fn(async () => index);
    const loader = createSearchIndexLoader(fetchIndex);

    expect(loader.getState().status).toBe("idle");
    loader.load();
    loader.load();
    expect(loader.getState().status).toBe("loading");
    await vi.waitFor(() => expect(loader.getState().status).toBe("ready"));
    loader.load();

    expect(fetchIndex).toHaveBeenCalledTimes(1);
    const state = loader.getState();
    if (state.status !== "ready") throw new Error("index non chargé");
    expect(state.search("F1")[0]).toMatchObject({ kind: "line" });
  });

  it("prévient les abonnés à chaque changement d'état", async () => {
    const loader = createSearchIndexLoader(async () => index);
    const seen: string[] = [];
    loader.subscribe(() => seen.push(loader.getState().status));

    loader.load();
    await vi.waitFor(() => expect(seen).toEqual(["loading", "ready"]));
  });

  it("signale un échec et retente au prochain chargement", async () => {
    const fetchIndex = vi
      .fn<() => Promise<SearchIndex>>()
      .mockRejectedValueOnce(new Error("hors ligne"))
      .mockResolvedValueOnce(index);
    const loader = createSearchIndexLoader(fetchIndex);

    loader.load();
    await vi.waitFor(() => expect(loader.getState().status).toBe("error"));
    loader.load();
    await vi.waitFor(() => expect(loader.getState().status).toBe("ready"));
    expect(fetchIndex).toHaveBeenCalledTimes(2);
  });

  it("retient si l'échec vient de la connexion ou du service", async () => {
    const offline = createSearchIndexLoader(() => Promise.reject(new TypeError("Failed to fetch")));
    const broken = createSearchIndexLoader(() => Promise.reject(new Error("HTTP 500")));

    offline.load();
    broken.load();
    await vi.waitFor(() =>
      expect(offline.getState()).toEqual({ status: "error", failure: "network" }),
    );
    expect(broken.getState()).toEqual({ status: "error", failure: "server" });
  });
});
