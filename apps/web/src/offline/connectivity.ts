import { DATA_BASE_URL, DATA_META_FILE } from "@rouen-bus/core";
import { OFFLINE_COPY_HEADER } from "../sw/networkFirst.ts";

/**
 * Sur un réseau inutilisable, `navigator.onLine` reste vrai et aucun événement `online` ne
 * viendra : seule une nouvelle requête dit si le réseau répond de nouveau.
 */
export const PROBE_INTERVAL_MS = 60_000;

/** Au-delà des 4 s après lesquelles le service worker sert la copie (sw/networkFirst.ts). */
const PROBE_TIMEOUT_MS = 5_000;

export type ConnectivityEnv = {
  online(): boolean;
  hidden(): boolean;
  onOnline(listener: () => void): void;
  onOffline(listener: () => void): void;
  /** `meta.json` demandé à travers le service worker. */
  probe(): Promise<Response>;
};

export type Connectivity = {
  isOffline(): boolean;
  /** Rend la fonction de désabonnement. */
  subscribe(listener: () => void): () => void;
  /** Toute réponse de `/data` : celle de la copie fait vérifier le réseau. */
  report(response: Response): void;
  /** Vérifie le réseau, après une requête de `/data` qui n'a pas abouti. */
  check(): void;
};

/**
 * Le réseau répond s'il sert un JSON qui ne vient pas de la copie : la page d'un portail
 * captif ou une erreur du serveur ne comptent pas.
 */
async function reachable(probe: () => Promise<Response>): Promise<boolean> {
  try {
    const response = await probe();
    if (!response.ok || response.headers.has(OFFLINE_COPY_HEADER)) return false;
    await response.json();
    return true;
  } catch {
    return false;
  }
}

/**
 * État hors ligne de l'app. Il commence sur l'événement `offline`, ou quand une vérification
 * de `meta.json` échoue. Une réponse de la copie seule ne suffit pas : le service worker la
 * sert aussi sur un réseau simplement lent. Il finit quand une vérification réussit.
 */
export function createConnectivity(env: ConnectivityEnv): Connectivity {
  let offline = !env.online();
  let timer: ReturnType<typeof setInterval> | undefined;
  let checking = false;
  const listeners = new Set<() => void>();

  const check = () => {
    if (checking) return;
    checking = true;
    reachable(env.probe).then((ok) => {
      checking = false;
      set(!ok || !env.online());
    });
  };

  const startProbing = () => {
    clearInterval(timer);
    timer = setInterval(() => {
      if (env.online() && !env.hidden()) check();
    }, PROBE_INTERVAL_MS);
  };

  function set(next: boolean) {
    if (next === offline) return;
    offline = next;
    if (offline) startProbing();
    else clearInterval(timer);
    for (const listener of listeners) listener();
  }

  if (offline) startProbing();
  env.onOffline(() => set(true));
  env.onOnline(check);

  return {
    isOffline: () => offline,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    report(response) {
      const fromCopy = response.headers.has(OFFLINE_COPY_HEADER);
      if (fromCopy ? !offline : offline && env.online()) check();
    },
    check,
  };
}

const browserEnv = (): ConnectivityEnv => ({
  online: () => navigator.onLine,
  hidden: () => document.hidden,
  onOnline: (listener) => window.addEventListener("online", listener),
  onOffline: (listener) => window.addEventListener("offline", listener),
  probe: () =>
    fetch(`${DATA_BASE_URL}/${DATA_META_FILE}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    }),
});

// Vitest tourne sous Node, sans window : l'app y reste en ligne.
const nodeEnv: ConnectivityEnv = {
  online: () => true,
  hidden: () => false,
  onOnline: () => {},
  onOffline: () => {},
  probe: () => Promise.reject(new Error("Pas de réseau sous Node")),
};

/** Instance partagée par les chargeurs de données, le bandeau et le temps réel. */
export const connectivity = createConnectivity(
  typeof window === "undefined" ? nodeEnv : browserEnv(),
);

/** `fetch` des fichiers de `/data`, qui tient l'état hors ligne à jour. */
export async function fetchDataFile(url: string): Promise<Response> {
  try {
    const response = await fetch(url);
    connectivity.report(response);
    return response;
  } catch (error) {
    connectivity.check();
    throw error;
  }
}
