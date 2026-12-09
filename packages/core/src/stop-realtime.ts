import { combineStatuses, feedStatus, type RealtimeStatus } from "./realtime-status.ts";

/** URL des passages temps réel d'une zone d'arrêt, servie par la fonction `api/`. */
export function stopRealtimeUrl(stopAreaId: string): string {
  return `/api/stops/${encodeURIComponent(stopAreaId)}/realtime`;
}

/** État d'un flux d'exploitant au moment de la lecture. */
export interface RealtimeFeedStatus {
  operator: string;
  ok: boolean;
  /** Horodatage d'en-tête du flux, en secondes POSIX. null si le flux est en échec ou ne le publie pas. */
  timestamp: number | null;
  /** Âge des données au moment de la réponse, en secondes. null si l'horodatage manque. */
  age: number | null;
  status: RealtimeStatus;
}

/** Passage temps réel d'un trajet à un quai de la zone d'arrêt. */
export interface RealtimePassage {
  /** Exploitant dont le flux publie ce passage : son horodatage est dans `feeds`. */
  operator: string;
  trip_id: string;
  stop_id: string;
  /** Distingue deux passages d'un même trajet au même quai, sur une ligne en boucle. */
  stop_sequence: number | null;
  /** Heure prévue, en secondes POSIX. */
  time: number | null;
  /** Retard en secondes. null quand le flux ne le publie pas : ce n'est pas un retard nul. */
  delay: number | null;
  /** Le trajet ne dessert pas ce quai. */
  skipped: boolean;
}

/** Trajet supprimé en entier : aucun de ses passages n'a lieu. */
export interface CancelledTrip {
  operator: string;
  trip_id: string;
  /** Journée de service (AAAAMMJJ), null si le flux ne la publie pas. */
  start_date: string | null;
}

/** Réponse de `GET /api/stops/{stopAreaId}/realtime`. */
export interface StopRealtime {
  /** Heure de génération de la réponse, en secondes POSIX. */
  generated_at: number;
  /** Résumé des flux au moment de la réponse. Une réponse gardée vieillit : voir `stopRealtimeStatus`. */
  status: RealtimeStatus;
  /** Un état par exploitant qui dessert la zone d'arrêt, même en échec. */
  feeds: RealtimeFeedStatus[];
  /** Triés par heure prévue. Les passages de plus d'une minute dans le passé sont retirés. */
  passages: RealtimePassage[];
  /** Trajets supprimés des exploitants lus, qu'ils desservent ou non la zone d'arrêt. */
  cancelled_trips: CancelledTrip[];
}

/**
 * État du temps réel d'une zone d'arrêt pour l'affichage : une réponse gardée après un
 * rafraîchissement en échec finit par être périmée. `null` : pas de réponse.
 * `receivedAtMs` et `nowMs` viennent de l'horloge du client, jamais comparée à celle du serveur.
 */
export function stopRealtimeStatus(
  response: StopRealtime | null,
  receivedAtMs: number,
  nowMs: number,
): RealtimeStatus {
  if (response === null) return "unavailable";
  const elapsedSeconds = (nowMs - receivedAtMs) / 1000;
  return combineStatuses(response.feeds.map((feed) => feedStatus(feed, elapsedSeconds)));
}
