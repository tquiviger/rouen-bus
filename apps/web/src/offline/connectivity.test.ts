import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OFFLINE_COPY_HEADER } from "../sw/networkFirst.ts";
import { type ConnectivityEnv, createConnectivity, PROBE_INTERVAL_MS } from "./connectivity.ts";

const fromNetwork = () => new Response("{}");
const fromCopy = () => new Response("{}", { headers: { [OFFLINE_COPY_HEADER]: "1" } });
/** Laisse aboutir les vérifications en cours, sans avancer jusqu'à la suivante. */
const settle = () => vi.advanceTimersByTimeAsync(0);
const unreachable = () => Promise.reject(new TypeError("Failed to fetch"));

/** Réseau et événements du navigateur pilotés par le test. */
function fakeEnv(online = true) {
  const listeners = { online: new Set<() => void>(), offline: new Set<() => void>() };
  let probeResult: () => Promise<Response> = async () => fromNetwork();
  const probe = vi.fn(() => probeResult());
  const env: ConnectivityEnv = {
    online: () => online,
    hidden: () => false,
    onOnline: (listener) => listeners.online.add(listener),
    onOffline: (listener) => listeners.offline.add(listener),
    probe,
  };
  return {
    env,
    probe,
    probeWith(result: () => Promise<Response>) {
      probeResult = result;
    },
    goOffline() {
      online = false;
      for (const listener of listeners.offline) listener();
    },
    goOnline() {
      online = true;
      for (const listener of listeners.online) listener();
    },
  };
}

describe("createConnectivity", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("démarre hors ligne si le navigateur l'est déjà", () => {
    expect(createConnectivity(fakeEnv(false).env).isOffline()).toBe(true);
    expect(createConnectivity(fakeEnv(true).env).isOffline()).toBe(false);
  });

  it("passe hors ligne sur l'événement offline et prévient les abonnés", () => {
    const fake = fakeEnv();
    const connectivity = createConnectivity(fake.env);
    const listener = vi.fn();
    connectivity.subscribe(listener);

    fake.goOffline();

    expect(connectivity.isOffline()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("vérifie le réseau sur une réponse de la copie et passe hors ligne s'il ne répond pas", async () => {
    const fake = fakeEnv();
    const connectivity = createConnectivity(fake.env);
    fake.probeWith(unreachable);

    connectivity.report(fromCopy());
    expect(connectivity.isOffline()).toBe(false);
    await settle();

    expect(fake.probe).toHaveBeenCalledTimes(1);
    expect(connectivity.isOffline()).toBe(true);
  });

  it("reste en ligne sur une réponse de la copie quand le réseau, seulement lent, répond", async () => {
    const fake = fakeEnv();
    const connectivity = createConnectivity(fake.env);

    connectivity.report(fromCopy());
    await settle();

    expect(fake.probe).toHaveBeenCalledTimes(1);
    expect(connectivity.isOffline()).toBe(false);
  });

  it("tient pour injoignable un réseau qui répond par la copie, une erreur ou autre chose que du JSON", async () => {
    for (const answer of [
      async () => fromCopy(),
      async () => new Response("{}", { status: 503 }),
      async () => new Response("<html>Portail captif</html>"),
    ]) {
      const fake = fakeEnv();
      const connectivity = createConnectivity(fake.env);
      fake.probeWith(answer);

      connectivity.report(fromCopy());
      await settle();

      expect(connectivity.isOffline()).toBe(true);
    }
  });

  it("ne lance qu'une vérification à la fois", async () => {
    const fake = fakeEnv();
    const connectivity = createConnectivity(fake.env);

    connectivity.report(fromCopy());
    connectivity.report(fromCopy());
    connectivity.check();
    await settle();

    expect(fake.probe).toHaveBeenCalledTimes(1);
  });

  it("ne prévient pas les abonnés quand l'état ne change pas", async () => {
    const fake = fakeEnv();
    const connectivity = createConnectivity(fake.env);
    const listener = vi.fn();
    connectivity.subscribe(listener);
    fake.probeWith(unreachable);

    connectivity.report(fromNetwork());
    connectivity.report(fromCopy());
    await settle();
    connectivity.report(fromCopy());
    await settle();

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("revient en ligne sur l'événement online suivi d'une réponse du réseau", async () => {
    const fake = fakeEnv();
    const connectivity = createConnectivity(fake.env);
    fake.goOffline();

    fake.goOnline();
    expect(connectivity.isOffline()).toBe(true);
    await settle();
    expect(connectivity.isOffline()).toBe(false);
  });

  it("reste hors ligne si la vérification après l'événement online échoue", async () => {
    const fake = fakeEnv();
    const connectivity = createConnectivity(fake.env);
    fake.goOffline();

    fake.probeWith(unreachable);
    fake.goOnline();
    await settle();

    expect(fake.probe).toHaveBeenCalledTimes(1);
    expect(connectivity.isOffline()).toBe(true);
  });

  it("vérifie le réseau, sans le croire sur parole, quand une réponse du réseau arrive hors ligne", async () => {
    const fake = fakeEnv();
    const connectivity = createConnectivity(fake.env);
    fake.probeWith(unreachable);
    connectivity.report(fromCopy());
    await settle();

    connectivity.report(fromNetwork());
    await settle();
    expect(fake.probe).toHaveBeenCalledTimes(2);
    expect(connectivity.isOffline()).toBe(true);

    fake.probeWith(async () => fromNetwork());
    connectivity.report(fromNetwork());
    await settle();
    expect(connectivity.isOffline()).toBe(false);
  });

  it("revérifie à intervalle quand le navigateur se dit en ligne mais que le réseau ne répond pas", async () => {
    const fake = fakeEnv();
    const connectivity = createConnectivity(fake.env);
    fake.probeWith(unreachable);
    connectivity.report(fromCopy());
    await settle();

    fake.probeWith(async () => fromNetwork());
    await vi.advanceTimersByTimeAsync(PROBE_INTERVAL_MS);

    expect(fake.probe).toHaveBeenCalledTimes(2);
    expect(connectivity.isOffline()).toBe(false);
    await vi.advanceTimersByTimeAsync(PROBE_INTERVAL_MS * 3);
    expect(fake.probe).toHaveBeenCalledTimes(2);
  });

  it("revérifie à intervalle aussi quand l'app a démarré hors ligne", async () => {
    const fake = fakeEnv(false);
    const connectivity = createConnectivity(fake.env);
    fake.probeWith(async () => fromCopy());
    fake.goOnline();
    await settle();
    expect(connectivity.isOffline()).toBe(true);

    fake.probeWith(async () => fromNetwork());
    await vi.advanceTimersByTimeAsync(PROBE_INTERVAL_MS);

    expect(connectivity.isOffline()).toBe(false);
  });

  it("ne revérifie pas à intervalle tant que le navigateur se dit hors ligne", async () => {
    const fake = fakeEnv();
    createConnectivity(fake.env);
    fake.goOffline();

    await vi.advanceTimersByTimeAsync(PROBE_INTERVAL_MS * 3);

    expect(fake.probe).not.toHaveBeenCalled();
  });
});
