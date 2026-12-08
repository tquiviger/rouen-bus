const GTFS_TIME = /^(\d{1,3}):([0-5]\d):([0-5]\d)$/;

/**
 * Secondes écoulées depuis « midi moins 12 h » de la journée de service.
 * Un horaire GTFS peut dépasser 24:00:00 pour un trajet qui finit après minuit.
 */
export function parseGtfsTime(value: string): number {
  const match = GTFS_TIME.exec(value);
  if (!match) {
    throw new Error(`Horaire GTFS invalide : « ${value} »`);
  }
  const [, hours, minutes, seconds] = match;
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}
