import type { SearchIndex } from "@rouen-bus/core";
import { describe, expect, it, vi } from "vitest";
import { loadFailure } from "../components/loadFailure.ts";
import searchIndex from "../search/searchIndex.fixture.json" with { type: "json" };
import { createSearchIndexLoader } from "../search/searchIndexLoader.ts";
import { indexFromLoader, latestOnly, loadLineData } from "./lineData.ts";
import metro from "./metro.fixture.json" with { type: "json" };

const getIndex = async () => searchIndex as unknown as SearchIndex;

/** Serveur de données en mémoire : chemin sous DATA_BASE_URL vers contenu, 404 sinon. */
function fakeFetch(files: Record<string, unknown>, status = 200) {
  return async (url: string) => {
    const path = url.replace(/^\/data\//, "");
    if (!(path in files)) return new Response("", { status: 404 });
    return new Response(JSON.stringify(files[path]), { status });
  };
}

describe("loadLineData", () => {
  it("charge le fichier de la ligne et les lignes du réseau", async () => {
    const data = await loadLineData("tcar-90", {
      fetchData: fakeFetch({ "lines/tcar-90.json": metro }),
      getIndex,
    });
    expect(data.status).toBe("ready");
    if (data.status !== "ready") return;
    expect(data.details.line.shortName).toBe("Métro");
    expect(data.linesById.get("tcar-91")?.shortName).toBe("T1");
  });

  it("répond introuvable pour une ligne absente de l'index", async () => {
    const data = await loadLineData("tcar-inconnue", {
      fetchData: fakeFetch({ "lines/tcar-inconnue.json": metro }),
      getIndex,
    });
    expect(data.status).toBe("notFound");
  });

  it("ignore la page HTML servie à la place d'un fichier absent", async () => {
    const devServer = async () =>
      new Response("<!doctype html>", { headers: { "content-type": "text/html" } });
    const data = await loadLineData("tcar-inconnue", { fetchData: devServer, getIndex });
    expect(data.status).toBe("notFound");
  });

  it("répond introuvable quand le fichier de la ligne manque", async () => {
    const data = await loadLineData("tcar-90", { fetchData: fakeFetch({}), getIndex });
    expect(data.status).toBe("notFound");
  });

  it("échoue sur une erreur serveur", async () => {
    const fetchData = fakeFetch({ "lines/tcar-90.json": metro }, 500);
    await expect(loadLineData("tcar-90", { fetchData, getIndex })).rejects.toThrow("HTTP 500");
  });
});

describe("indexFromLoader", () => {
  it("attend l'index du chargeur partagé sans le retélécharger", async () => {
    const fetchIndex = vi.fn(getIndex);
    const loader = createSearchIndexLoader(fetchIndex);
    const first = await indexFromLoader(loader);
    expect(await indexFromLoader(loader)).toBe(first);
    expect(first.lines[0]?.shortName).toBe("Métro");
    expect(fetchIndex).toHaveBeenCalledTimes(1);
  });

  it("échoue avec le chargeur, puis relance au prochain appel", async () => {
    const fetchIndex = vi
      .fn<() => Promise<SearchIndex>>()
      .mockRejectedValueOnce(new Error("hors ligne"))
      .mockImplementation(getIndex);
    const loader = createSearchIndexLoader(fetchIndex);
    await expect(indexFromLoader(loader)).rejects.toThrow();
    expect((await indexFromLoader(loader)).lines.length).toBeGreaterThan(0);
  });

  it("transmet la cause de l'échec du chargeur", async () => {
    const loader = createSearchIndexLoader(() => Promise.reject(new TypeError("Failed to fetch")));
    const error = await indexFromLoader(loader).catch((e: unknown) => e);
    expect(loadFailure(error, true)).toBe("network");
  });
});

/** Promesse résolue ou rejetée à la main. */
function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("latestOnly", () => {
  it("ignore la réponse d'une requête remplacée, réussie ou en échec", async () => {
    const requests = latestOnly<string>();
    const onSuccess = vi.fn();
    const onError = vi.fn();
    const first = deferred<string>();
    const second = deferred<string>();
    const third = deferred<string>();

    requests.run(first.promise, onSuccess, onError);
    requests.run(second.promise, onSuccess, onError);
    second.resolve("B");
    first.resolve("A");
    await vi.waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    requests.run(third.promise, onSuccess, onError);
    third.resolve("C");
    await vi.waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(2));
    expect(onSuccess.mock.calls).toEqual([["B"], ["C"]]);

    const fourth = deferred<string>();
    requests.run(fourth.promise, onSuccess, onError);
    requests.run(deferred<string>().promise, onSuccess, onError);
    fourth.reject(new Error("hors ligne"));
    await Promise.resolve();
    await Promise.resolve();
    expect(onError).not.toHaveBeenCalled();
  });

  it("ne délivre plus rien après cancel", async () => {
    const requests = latestOnly<string>();
    const onSuccess = vi.fn();
    const pending = deferred<string>();
    requests.run(pending.promise, onSuccess, () => {});
    requests.cancel();
    pending.resolve("A");
    await pending.promise;
    await Promise.resolve();
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
