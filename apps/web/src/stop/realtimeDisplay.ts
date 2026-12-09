import { feedStatus, type StopRealtime } from "@rouen-bus/core";

/** Dernière réponse reçue : temps réel de la zone d'arrêt, ou véhicules d'une ligne (#81). */
export type RealtimeSnapshot<T = StopRealtime> = {
  response: T | null;
  /**
   * Instant de génération de `response` sur l'horloge du client : réception moins l'en-tête
   * `Age` du cache. Jamais comparé à l'horloge du serveur.
   */
  receivedAtMs: number | null;
  /** Au moins une requête a abouti, réussie ou non. */
  settled: boolean;
  /** Sondage suspendu hors ligne (livePolling.ts) : pas une panne. */
  offline?: boolean;
};

/**
 * - `pending` : première requête en cours, rien à signaler encore.
 * - `live` : tous les flux ont moins de 2 minutes.
 * - `partial` : certains flux seulement ; les départs des autres restent théoriques.
 * - `unavailable` : aucun flux à jour, seuls les horaires théoriques restent.
 * - `offline` : app hors ligne, le bandeau le dit déjà ; horaires théoriques sans mention de panne.
 */
export type RealtimeDisplayStatus = "pending" | "live" | "partial" | "unavailable" | "offline";

/**
 * État à afficher et réponse à rapprocher des horaires, réduite aux passages et suppressions
 * des flux à jour : un flux en panne ou de plus de 2 minutes n'est jamais affiché.
 */
export function displayedRealtime(
  { response, receivedAtMs, settled, offline }: RealtimeSnapshot,
  nowMs: number,
): { status: RealtimeDisplayStatus; response: StopRealtime | null } {
  if (offline === true) return { status: "offline", response: null };
  if (response === null || receivedAtMs === null) {
    return { status: settled ? "unavailable" : "pending", response: null };
  }
  const elapsedSeconds = (nowMs - receivedAtMs) / 1000;
  const live = new Set(
    response.feeds
      .filter((feed) => feedStatus(feed, elapsedSeconds) === "live")
      .map((feed) => feed.operator),
  );
  if (live.size === 0) return { status: "unavailable", response: null };
  if (live.size === response.feeds.length) return { status: "live", response };
  return {
    status: "partial",
    response: {
      ...response,
      passages: response.passages.filter((passage) => live.has(passage.operator)),
      cancelled_trips: response.cancelled_trips.filter((trip) => live.has(trip.operator)),
    },
  };
}
