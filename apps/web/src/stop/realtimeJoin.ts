import type { StopDepartures, StopRealtime } from "@rouen-bus/core";

/** Un trajet repasse au même quai 24 h plus tard : la moitié suffit à distinguer les jours. */
const SAME_SERVICE_DAY_MS = 12 * 3_600_000;

/** Passage théorique, identifié comme dans le flux temps réel. */
export type PredictedDeparture = {
  /** Journée de service (AAAAMMJJ). */
  serviceDate: string;
  tripId: string;
  stopId: string;
  stopSequence: number;
  scheduledAt: Date;
};

/** `cancelled` : trajet supprimé, ou quai que le trajet ne dessert pas. */
export type Prediction = { realtimeAt: Date } | { cancelled: true };

export type Predict = (departure: PredictedDeparture) => Prediction | null;

type Entry = {
  /** Heure prévue en millisecondes, null si le flux ne donne que le retard. */
  at: number | null;
  delayMs: number | null;
  skipped: boolean;
};

const key = (tripId: string, stopId: string, stopSequence: number | null) =>
  `${tripId}\u0000${stopId}\u0000${stopSequence ?? ""}`;

/** Horaires (secondes de journée de service) par rang, pour les trajets qui repassent au quai. */
function loopOccurrences(
  departures: Pick<StopDepartures, "groups">,
): Map<string, Map<number, number>> {
  const occurrences = new Map<string, Map<number, number>>();
  for (const group of departures.groups) {
    for (const [time, , tripId, stopSequence] of group.departures) {
      const tripAtStop = key(tripId, group.stopId, null);
      const bySequence = occurrences.get(tripAtStop) ?? new Map<number, number>();
      bySequence.set(stopSequence, time);
      occurrences.set(tripAtStop, bySequence);
    }
  }
  for (const [tripAtStop, bySequence] of occurrences) {
    if (bySequence.size < 2) occurrences.delete(tripAtStop);
  }
  return occurrences;
}

/**
 * Rapproche le temps réel des passages théoriques de la zone d'arrêt (`departures`). Jointure
 * sur (trip_id, stop_id, stop_sequence). Un passage temps réel sans rang va, sur une boucle, au
 * passage du trajet au quai le plus proche de l'heure prévue.
 */
export function createPredictions(
  response: Pick<StopRealtime, "generated_at" | "passages" | "cancelled_trips">,
  departures: Pick<StopDepartures, "groups">,
): Predict {
  const entries = new Map<string, Entry>();
  for (const passage of response.passages) {
    entries.set(key(passage.trip_id, passage.stop_id, passage.stop_sequence), {
      at: passage.time === null ? null : passage.time * 1000,
      delayMs: passage.delay === null ? null : passage.delay * 1000,
      skipped: passage.skipped,
    });
  }
  const cancelled = new Map<string, (string | null)[]>();
  for (const trip of response.cancelled_trips) {
    cancelled.set(trip.trip_id, [...(cancelled.get(trip.trip_id) ?? []), trip.start_date]);
  }
  const loops = loopOccurrences(departures);
  const generatedAtMs = response.generated_at * 1000;
  // Le flux ne donne pas toujours la date du trajet : on retient l'occurrence la plus proche de
  // l'heure prévue, ou de la réponse quand le flux ne donne pas d'heure.
  const sameDay = (scheduledAt: Date, reference: number) =>
    Math.abs(scheduledAt.getTime() - reference) < SAME_SERVICE_DAY_MS;

  return ({ serviceDate, tripId, stopId, stopSequence, scheduledAt }) => {
    const cancelledDates = cancelled.get(tripId);
    if (
      cancelledDates?.some((date) =>
        date === null ? sameDay(scheduledAt, generatedAtMs) : date === serviceDate,
      )
    ) {
      return { cancelled: true };
    }

    let entry = entries.get(key(tripId, stopId, stopSequence));
    if (entry === undefined) {
      entry = entries.get(key(tripId, stopId, null));
      if (entry === undefined) return null;
      const reference = entry.at ?? generatedAtMs;
      const siblings = loops.get(key(tripId, stopId, null));
      const own = siblings?.get(stopSequence);
      if (siblings !== undefined && own !== undefined) {
        const distance = (time: number) =>
          Math.abs(scheduledAt.getTime() + (time - own) * 1000 - reference);
        if ([...siblings.values()].some((time) => distance(time) < distance(own))) return null;
      }
    }

    if (!sameDay(scheduledAt, entry.at ?? generatedAtMs)) return null;
    if (entry.skipped) return { cancelled: true };
    if (entry.at !== null) return { realtimeAt: new Date(entry.at) };
    if (entry.delayMs !== null) {
      return { realtimeAt: new Date(scheduledAt.getTime() + entry.delayMs) };
    }
    return null;
  };
}
