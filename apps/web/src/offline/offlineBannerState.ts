import type { DataMeta } from "@rouen-bus/core";
import type { Connectivity } from "./connectivity.ts";

/** Un réseau qui tombe et revient dans ce délai ne fait rien annoncer. */
export const SETTLE_MS = 2_000;

/** Durée du « Connexion rétablie. » : vidée ensuite, la zone ne le relira pas. */
export const RECONNECTED_MS = 5_000;

/** `copy` : meta.json de la copie hors ligne, null sans copie sur l'appareil. */
export type BannerState =
  | { status: "online"; reconnected: boolean }
  | { status: "offline"; copy: DataMeta | null };

export type OfflineBannerDeps = {
  connectivity: Pick<Connectivity, "isOffline" | "subscribe">;
  /** null sans copie ; rejette si elle n'a pas pu être lue. */
  readCopyMeta: () => Promise<DataMeta | null>;
};

/**
 * Contenu du bandeau, qui suit l'état hors ligne une fois celui-ci stable. Le texte n'apparaît
 * qu'une fois les dates lues : une seule annonce, déjà complète.
 */
export function createOfflineBannerState(deps: OfflineBannerDeps) {
  let state: BannerState = { status: "online", reconnected: false };
  let lastCopy: DataMeta | null = null;
  // Invalide une lecture de la copie en cours quand l'état change entre-temps.
  let generation = 0;
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  let resetTimer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  const set = (next: BannerState) => {
    state = next;
    for (const listener of listeners) listener();
  };

  const showOffline = async (current: number) => {
    let copy: DataMeta | null;
    try {
      copy = await deps.readCopyMeta();
      lastCopy = copy;
    } catch {
      copy = lastCopy;
    }
    if (current === generation) set({ status: "offline", copy });
  };

  const apply = () => {
    const current = generation;
    if (deps.connectivity.isOffline()) {
      clearTimeout(resetTimer);
      if (state.status !== "offline") void showOffline(current);
    } else if (state.status === "offline") {
      set({ status: "online", reconnected: true });
      resetTimer = setTimeout(() => set({ status: "online", reconnected: false }), RECONNECTED_MS);
    }
  };

  const schedule = () => {
    generation += 1;
    clearTimeout(settleTimer);
    settleTimer = setTimeout(apply, SETTLE_MS);
  };

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** Rend la fonction d'arrêt. */
    start(): () => void {
      const unsubscribe = deps.connectivity.subscribe(schedule);
      schedule();
      return () => {
        unsubscribe();
        generation += 1;
        clearTimeout(settleTimer);
        clearTimeout(resetTimer);
      };
    },
  };
}
