import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NETWORK_TIMEOUT_MS, networkFirst, OFFLINE_COPY_HEADER } from "./networkFirst.ts";

const REQUEST = new Request("https://rouen-bus.example/data/meta.json");

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const noCopy = async () => undefined;
const copy = async () => new Response("copie", { headers: { "Content-Type": "application/json" } });

describe("networkFirst", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("rend la réponse du réseau arrivée à temps, sans lire la copie", async () => {
    const matchCopy = vi.fn(copy);
    const response = await networkFirst(REQUEST, {
      fetch: async () => new Response("réseau"),
      matchCopy,
    });
    expect(await response.text()).toBe("réseau");
    expect(response.headers.has(OFFLINE_COPY_HEADER)).toBe(false);
    expect(matchCopy).not.toHaveBeenCalled();
  });

  it("rend une erreur HTTP du réseau telle quelle", async () => {
    const response = await networkFirst(REQUEST, {
      fetch: async () => new Response("absent", { status: 404 }),
      matchCopy: copy,
    });
    expect(response.status).toBe(404);
  });

  it("se replie sur la copie quand le réseau échoue, en le signalant", async () => {
    const response = await networkFirst(REQUEST, {
      fetch: () => Promise.reject(new TypeError("Failed to fetch")),
      matchCopy: copy,
    });
    expect(await response.text()).toBe("copie");
    expect(response.headers.get(OFFLINE_COPY_HEADER)).toBe("1");
    expect(response.headers.get("Content-Type")).toBe("application/json");
  });

  it("propage l'échec du réseau quand la copie n'a pas le fichier", async () => {
    const error = new TypeError("Failed to fetch");
    await expect(
      networkFirst(REQUEST, { fetch: () => Promise.reject(error), matchCopy: noCopy }),
    ).rejects.toBe(error);
  });

  it("se replie sur la copie après le délai de 4 s", async () => {
    const network = deferred<Response>();
    const result = networkFirst(REQUEST, { fetch: () => network.promise, matchCopy: copy });
    await vi.advanceTimersByTimeAsync(NETWORK_TIMEOUT_MS - 1);
    let settled = false;
    void result.then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const response = await result;
    expect(await response.text()).toBe("copie");
    expect(response.headers.get(OFFLINE_COPY_HEADER)).toBe("1");
    network.reject(new TypeError("trop tard"));
  });

  it("continue d'attendre le réseau après le délai quand la copie n'a pas le fichier", async () => {
    const network = deferred<Response>();
    const result = networkFirst(REQUEST, { fetch: () => network.promise, matchCopy: noCopy });
    await vi.advanceTimersByTimeAsync(NETWORK_TIMEOUT_MS * 2);
    network.resolve(new Response("lent"));
    expect(await (await result).text()).toBe("lent");
  });
});
