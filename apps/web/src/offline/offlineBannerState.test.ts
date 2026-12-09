import type { DataMeta } from "@rouen-bus/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOfflineBannerState, RECONNECTED_MS, SETTLE_MS } from "./offlineBannerState.ts";

const COPY: DataMeta = {
  generatedAt: "2026-12-08T04:12:00.000Z",
  validity: { start: "20261202", end: "20270829" },
};

function fakeConnectivity(offline: boolean) {
  const listeners = new Set<() => void>();
  return {
    connectivity: {
      isOffline: () => offline,
      subscribe(listener: () => void) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    set(next: boolean) {
      offline = next;
      for (const listener of listeners) listener();
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createOfflineBannerState", () => {
  it("passe hors ligne après un court délai, avec les dates de la copie", async () => {
    const fake = fakeConnectivity(false);
    const banner = createOfflineBannerState({
      connectivity: fake.connectivity,
      readCopyMeta: async () => COPY,
    });
    banner.start();

    fake.set(true);
    await vi.advanceTimersByTimeAsync(SETTLE_MS - 1);
    expect(banner.getState()).toEqual({ status: "online", reconnected: false });
    await vi.advanceTimersByTimeAsync(1);

    expect(banner.getState()).toEqual({ status: "offline", copy: COPY });
  });

  it("ignore un réseau qui tombe et revient aussitôt", async () => {
    const fake = fakeConnectivity(false);
    const banner = createOfflineBannerState({
      connectivity: fake.connectivity,
      readCopyMeta: async () => COPY,
    });
    const listener = vi.fn();
    banner.subscribe(listener);
    banner.start();

    fake.set(true);
    await vi.advanceTimersByTimeAsync(SETTLE_MS / 2);
    fake.set(false);
    await vi.advanceTimersByTimeAsync(SETTLE_MS * 2);

    expect(listener).not.toHaveBeenCalled();
    expect(banner.getState()).toEqual({ status: "online", reconnected: false });
  });

  it("annonce le retour du réseau, puis vide la zone", async () => {
    const fake = fakeConnectivity(true);
    const banner = createOfflineBannerState({
      connectivity: fake.connectivity,
      readCopyMeta: async () => COPY,
    });
    banner.start();
    await vi.advanceTimersByTimeAsync(SETTLE_MS);

    fake.set(false);
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    expect(banner.getState()).toEqual({ status: "online", reconnected: true });
    await vi.advanceTimersByTimeAsync(RECONNECTED_MS);

    expect(banner.getState()).toEqual({ status: "online", reconnected: false });
  });

  it("garde les dates déjà lues quand la copie devient illisible", async () => {
    const fake = fakeConnectivity(true);
    const readCopyMeta = vi.fn(async (): Promise<DataMeta | null> => COPY);
    const banner = createOfflineBannerState({ connectivity: fake.connectivity, readCopyMeta });
    banner.start();
    await vi.advanceTimersByTimeAsync(SETTLE_MS);
    fake.set(false);
    await vi.advanceTimersByTimeAsync(SETTLE_MS);

    readCopyMeta.mockRejectedValue(new Error("Cache Storage indisponible"));
    fake.set(true);
    await vi.advanceTimersByTimeAsync(SETTLE_MS);

    expect(banner.getState()).toEqual({ status: "offline", copy: COPY });
  });

  it("n'a pas de dates sans copie sur l'appareil", async () => {
    const banner = createOfflineBannerState({
      connectivity: fakeConnectivity(true).connectivity,
      readCopyMeta: async () => null,
    });
    banner.start();
    await vi.advanceTimersByTimeAsync(SETTLE_MS);

    expect(banner.getState()).toEqual({ status: "offline", copy: null });
  });

  it("ne publie plus rien après l'arrêt", async () => {
    const fake = fakeConnectivity(false);
    const banner = createOfflineBannerState({
      connectivity: fake.connectivity,
      readCopyMeta: async () => COPY,
    });
    const stop = banner.start();

    fake.set(true);
    stop();
    await vi.advanceTimersByTimeAsync(SETTLE_MS);

    expect(banner.getState()).toEqual({ status: "online", reconnected: false });
  });
});
