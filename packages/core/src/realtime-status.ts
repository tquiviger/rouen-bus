/** Au-delà, les données d'un flux sont périmées. */
export const STALE_AFTER_SECONDS = 120;

/**
 * - `live` : tous les flux ont répondu, avec des données de moins de 2 minutes.
 * - `stale` : temps réel ancien ou partiel, à afficher avec une mention.
 * - `unavailable` : aucun flux n'a répondu, seuls les passages théoriques restent.
 */
export type RealtimeStatus = "live" | "stale" | "unavailable";

/**
 * Âge des données d'un flux, en secondes. null si le flux ne publie pas d'horodatage : 0 est
 * la valeur par défaut du protobuf, pas une date.
 */
export function feedAge(timestamp: number | null, nowSeconds: number): number | null {
  // Un flux en avance sur notre horloge n'a pas d'âge négatif.
  return timestamp === null || timestamp === 0 ? null : Math.max(0, nowSeconds - timestamp);
}

/**
 * `age` : calculé par le serveur, null pour un flux sans horodatage, daté alors de la réponse.
 * `elapsedSeconds` : temps écoulé depuis la réponse, mesuré sur une seule horloge.
 */
export function feedStatus(
  feed: { ok: boolean; age: number | null },
  elapsedSeconds = 0,
): RealtimeStatus {
  if (!feed.ok) return "unavailable";
  return (feed.age ?? 0) + Math.max(0, elapsedSeconds) > STALE_AFTER_SECONDS ? "stale" : "live";
}

export function combineStatuses(statuses: readonly RealtimeStatus[]): RealtimeStatus {
  if (statuses.every((status) => status === "unavailable")) return "unavailable";
  if (statuses.every((status) => status === "live")) return "live";
  return "stale";
}
