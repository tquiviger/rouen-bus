import { type StopRealtime, stopRealtimeUrl } from "@rouen-bus/core";
import { type Connectivity, connectivity } from "../offline/connectivity.ts";
import type { RealtimeSnapshot } from "./realtimeDisplay.ts";

/** Visibilité de l'onglet, remplaçable dans les tests. */
export type Visibility = {
  isHidden(): boolean;
  /** Rend la fonction de désabonnement. */
  subscribe(listener: () => void): () => void;
};

export const documentVisibility: Visibility = {
  isHidden: () => document.hidden,
  subscribe(listener) {
    document.addEventListener("visibilitychange", listener);
    return () => document.removeEventListener("visibilitychange", listener);
  },
};

/**
 * Appelle `onTick` tout de suite puis toutes les `intervalMs`, seulement quand l'onglet est
 * visible, et dès qu'il le redevient. Rend la fonction d'arrêt.
 */
export function startTicker(
  intervalMs: number,
  visibility: Visibility,
  onTick: () => void,
): () => void {
  let timer: ReturnType<typeof setInterval> | undefined;
  const start = () => {
    clearInterval(timer);
    onTick();
    timer = setInterval(onTick, intervalMs);
  };
  const unsubscribe = visibility.subscribe(() => {
    if (visibility.isHidden()) clearInterval(timer);
    else start();
  });
  if (!visibility.isHidden()) start();
  return () => {
    clearInterval(timer);
    unsubscribe();
  };
}

/** Réponse de la fonction et son âge dans le cache du CDN (en-tête `Age`), en secondes. */
export type ServedRealtime<T = StopRealtime> = { response: T; ageSeconds: number };

export type RealtimePoller = {
  /** Annule la requête en cours et en lance une autre. */
  refresh(): void;
  /** Annule la requête en cours ; plus rien n'est publié. */
  stop(): void;
};

/**
 * Charge le temps réel à chaque `refresh` et publie la dernière réponse reçue. Un échec garde
 * la réponse précédente : c'est son âge qui écartera ses flux, un à un.
 *
 * Hors ligne, rien n'est demandé et le temps réel est oublié : les départs reviennent à
 * l'horaire théorique sans mention de panne, le bandeau hors ligne suffit. Le sondage reprend
 * dès le retour du réseau, ou au retour de l'onglet s'il est caché.
 */
export function createRealtimePoller<T = StopRealtime>(
  load: (signal: AbortSignal) => Promise<ServedRealtime<T>>,
  onChange: (snapshot: RealtimeSnapshot<T>) => void,
  nowMs: () => number = Date.now,
  offlineState: Pick<Connectivity, "isOffline" | "subscribe"> = connectivity,
  visibility: Visibility = documentVisibility,
): RealtimePoller {
  const offline: RealtimeSnapshot<T> = {
    response: null,
    receivedAtMs: null,
    settled: true,
    offline: true,
  };
  let snapshot: RealtimeSnapshot<T> = { response: null, receivedAtMs: null, settled: false };
  let controller: AbortController | null = null;

  const suspend = () => {
    controller?.abort();
    controller = null;
    if (snapshot === offline) return;
    snapshot = offline;
    onChange(snapshot);
  };

  const refresh = () => {
    if (offlineState.isOffline()) {
      suspend();
      return;
    }
    controller?.abort();
    const current = new AbortController();
    controller = current;
    load(current.signal).then(
      ({ response, ageSeconds }) => {
        if (current.signal.aborted) return;
        // L'âge en cache s'ajoute à celui des flux, mesuré par le serveur à la génération.
        snapshot = { response, receivedAtMs: nowMs() - ageSeconds * 1000, settled: true };
        onChange(snapshot);
      },
      () => {
        if (current.signal.aborted) return;
        const { response, receivedAtMs } = snapshot;
        snapshot = { response, receivedAtMs, settled: true };
        onChange(snapshot);
      },
    );
  };

  const unsubscribe = offlineState.subscribe(() => {
    if (offlineState.isOffline()) suspend();
    else if (!visibility.isHidden()) refresh();
  });

  return {
    refresh,
    stop() {
      unsubscribe();
      controller?.abort();
      controller = null;
    },
  };
}

export type FetchData = (url: string, init: { signal: AbortSignal }) => Promise<Response>;

/**
 * Passages temps réel d'une zone d'arrêt. Rejette sur une erreur HTTP ou une réponse qui n'est
 * pas celle de la fonction, comme la page HTML que sert `vite` sans la fonction.
 */
export async function fetchStopRealtime(
  stopAreaId: string,
  signal: AbortSignal,
  fetchData: FetchData = (url, init) => fetch(url, init),
): Promise<ServedRealtime> {
  const response = await fetchData(stopRealtimeUrl(stopAreaId), { signal });
  if (!response.ok) throw new Error(`Temps réel : HTTP ${response.status}`);
  const body = (await response.json()) as Partial<StopRealtime>;
  if (
    typeof body.generated_at !== "number" ||
    !Array.isArray(body.feeds) ||
    !Array.isArray(body.passages) ||
    !Array.isArray(body.cancelled_trips)
  ) {
    throw new Error("Temps réel : réponse inattendue");
  }
  return { response: body as StopRealtime, ageSeconds: cacheAge(response) };
}

/** En-tête `Age` du CDN, en secondes : 0 s'il manque ou n'est pas un nombre. */
export function cacheAge(response: Response): number {
  const age = Number(response.headers.get("Age"));
  return Number.isFinite(age) && age > 0 ? age : 0;
}
