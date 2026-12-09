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

/** Réponse de `GET /api/stops/{stopAreaId}/realtime`. */
export interface StopRealtime {
  /** Heure de génération de la réponse, en secondes POSIX. */
  generated_at: number;
  /** Un état par exploitant, même en échec. */
  feeds: RealtimeFeedStatus[];
  /** Triés par heure prévue. Les passages de plus d'une minute dans le passé sont retirés. */
  passages: RealtimePassage[];
}
