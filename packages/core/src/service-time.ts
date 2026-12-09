import { serviceDateToUtc } from "./service-date.ts";

/** Fuseau de tout le réseau Astuce (agency_timezone du GTFS). */
export const NETWORK_TIME_ZONE = "Europe/Paris";

const HOUR = 3_600_000;

/**
 * Un trajet repasse au même quai 24 h plus tard (23 ou 25 h un jour de changement d'heure) : la
 * moitié suffit à distinguer les jours quand un flux ne date pas ses trajets.
 */
export const SAME_SERVICE_DAY_MS = 12 * HOUR;

const offsetFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: NETWORK_TIME_ZONE,
  timeZoneName: "longOffset",
});

const dateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: NETWORK_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Date civile à Paris (AAAAMMJJ) d'un instant. */
export function networkDate(instant: Date): string {
  const parts = Object.fromEntries(
    dateFormat.formatToParts(instant).map((part) => [part.type, part.value]),
  );
  return `${parts.year}${parts.month}${parts.day}`;
}

/** Décalage de l'heure de Paris sur UTC à cet instant, en millisecondes. */
function parisOffset(utc: number): number {
  const name = offsetFormat.formatToParts(utc).find((part) => part.type === "timeZoneName");
  const match = /^GMT([+-])(\d{2}):(\d{2})$/.exec(name?.value ?? "");
  if (!match) {
    throw new Error(`Décalage horaire illisible : « ${name?.value} »`);
  }
  const [, sign, hours, minutes] = match;
  return (sign === "-" ? -1 : 1) * (Number(hours) * HOUR + Number(minutes) * 60_000);
}

/**
 * Origine des horaires GTFS d'une date de service : midi heure de Paris moins 12 h.
 * Diffère de minuit les jours de changement d'heure.
 */
export function serviceDayStart(serviceDate: string): number {
  // Midi UTC et midi à Paris tombent du même côté d'un changement d'heure (fait à 01:00 UTC).
  const noonUtc = serviceDateToUtc(serviceDate) + 12 * HOUR;
  return noonUtc - parisOffset(noonUtc) - 12 * HOUR;
}

/** Instant absolu d'un horaire GTFS (secondes, voir parseGtfsTime) d'une date de service. */
export function serviceTimeToInstant(serviceDate: string, seconds: number): Date {
  return new Date(serviceDayStart(serviceDate) + seconds * 1000);
}
