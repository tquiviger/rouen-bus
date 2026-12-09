import {
  addDays,
  buildServiceCalendar,
  type Calendar,
  type CalendarDate,
  type FeedInfo,
  type Trip,
} from "@rouen-bus/core";
import type { Network } from "./build-data.ts";
import { readTable } from "./read-table.ts";

/**
 * Jours, à partir d'aujourd'hui, où au moins un trajet doit circuler. Sert aussi de préavis
 * des avertissements de fin de flux. Pas le seul jour du build : le flux de décembre 2026
 * n'a aucun service le 1er mai.
 */
const HORIZON_DAYS = 7;

/** Dates AAAAMMJJ, bornes incluses. */
export interface Period {
  start: string;
  end: string;
}

/** Volumes et dates d'un flux GTFS, mesurés avant toute génération. */
export interface FeedSummary {
  lines: number;
  stopAreas: number;
  trips: number;
  stopTimes: number;
  /** feed_start_date de feed_info.txt, null si le fichier ou la date manque. */
  feedStart: string | null;
  /** feed_end_date de feed_info.txt, null si le fichier ou la date manque. */
  feedEnd: string | null;
  /** Dates où circule au moins un trajet, triées. */
  serviceDates: readonly string[];
  /** Trajets dont le service n'a aucune date : indice d'un calendrier tronqué. */
  tripsWithoutService: number;
}

export type FeedMinimums = Pick<FeedSummary, "lines" | "stopAreas" | "trips" | "stopTimes">;

/**
 * Environ 60 % des volumes du flux de décembre 2026 : 112 lignes, 1116 zones d'arrêt,
 * 23 358 trajets, 610 119 horaires. Assez bas pour un changement d'offre, assez haut pour
 * un fichier tronqué. À revoir à la main si le réseau change durablement.
 */
export const FEED_MINIMUMS: FeedMinimums = {
  lines: 65,
  stopAreas: 650,
  trips: 14_000,
  stopTimes: 365_000,
};

/** failures fait échouer le build, warnings seulement affichés. */
export interface FeedCheck {
  failures: string[];
  warnings: string[];
}

const VOLUME_LABELS: Readonly<Record<keyof FeedMinimums, string>> = {
  lines: "lignes",
  stopAreas: "zones d'arrêt",
  trips: "trajets",
  stopTimes: "horaires",
};

async function count(rows: AsyncIterable<unknown>): Promise<number> {
  let total = 0;
  for await (const _ of rows) total++;
  return total;
}

/** Mesure le flux sans rien générer. Lit stop_times.txt en entier, une fois de plus que la génération. */
export async function summarizeFeed({ gtfsDir, routes, stopAreas }: Network): Promise<FeedSummary> {
  const trips: Trip[] = [];
  for await (const trip of readTable(gtfsDir, "trips")) trips.push(trip);
  const calendar: Calendar[] = [];
  for await (const row of readTable(gtfsDir, "calendar")) calendar.push(row);
  const calendarDates: CalendarDate[] = [];
  for await (const row of readTable(gtfsDir, "calendar_dates")) calendarDates.push(row);
  let feedInfo: FeedInfo | undefined;
  for await (const row of readTable(gtfsDir, "feed_info")) feedInfo ??= row;

  const serviceCalendar = buildServiceCalendar(calendar, calendarDates);
  const serviceDates = new Set<string>();
  let tripsWithoutService = 0;
  for (const trip of trips) {
    const dates = serviceCalendar.datesOf(trip.serviceId);
    if (dates.length === 0) tripsWithoutService++;
    for (const date of dates) serviceDates.add(date);
  }
  return {
    lines: routes.length,
    stopAreas: stopAreas.length,
    trips: trips.length,
    stopTimes: await count(readTable(gtfsDir, "stop_times")),
    feedStart: feedInfo?.startDate ?? null,
    feedEnd: feedInfo?.endDate ?? null,
    // Comparaison lexicographique valable sur le format AAAAMMJJ.
    serviceDates: [...serviceDates].sort(),
    tripsWithoutService,
  };
}

/** AAAAMMJJ vers JJ/MM/AAAA. */
const formatDate = (date: string) => `${date.slice(6, 8)}/${date.slice(4, 6)}/${date.slice(0, 4)}`;

const formatPeriod = ({ start, end }: Period) => `du ${formatDate(start)} au ${formatDate(end)}`;

/** Les dates de feed_info.txt font foi ; chacune manquante est remplacée par la date de service extrême. */
function validityPeriod({ feedStart, feedEnd, serviceDates }: FeedSummary): Period | null {
  const start = feedStart ?? serviceDates[0];
  const end = feedEnd ?? serviceDates[serviceDates.length - 1];
  return start && end ? { start, end } : null;
}

/** Contrôle le flux à la date `today` (Paris, AAAAMMJJ). */
export function checkFeed(summary: FeedSummary, today: string, minimums: FeedMinimums): FeedCheck {
  const failures: string[] = [];
  const warnings: string[] = [];
  for (const [volume, label] of Object.entries(VOLUME_LABELS) as [keyof FeedMinimums, string][]) {
    if (summary[volume] < minimums[volume]) {
      failures.push(`${summary[volume]} ${label}, minimum ${minimums[volume]}`);
    }
  }

  const horizon = { start: today, end: addDays(today, HORIZON_DAYS - 1) };
  // Pas de contrôle du début : un flux publié avant sa période garde les données en cours.
  // Comparaisons lexicographiques valables sur le format AAAAMMJJ.
  const end = validityPeriod(summary)?.end;
  if (end !== undefined && today > end) {
    failures.push(`la période de validité a pris fin le ${formatDate(end)}`);
  } else if (end !== undefined && end <= horizon.end) {
    warnings.push(
      `la période de validité finit le ${formatDate(end)}, dans moins de ${HORIZON_DAYS} jours`,
    );
  }

  const { serviceDates, tripsWithoutService, trips } = summary;
  if (!serviceDates.some((date) => date >= horizon.start && date <= horizon.end)) {
    const hint =
      tripsWithoutService > 0
        ? ` ; ${tripsWithoutService} trajets sur ${trips} n'ont aucune date de service, calendrier peut-être tronqué`
        : "";
    failures.push(`aucun trajet ne circule ${formatPeriod(horizon)}${hint}`);
  } else {
    const last = serviceDates[serviceDates.length - 1];
    if (last !== undefined && last <= horizon.end) {
      warnings.push(
        `le dernier trajet circule le ${formatDate(last)}, dans moins de ${HORIZON_DAYS} jours`,
      );
    }
  }
  return { failures, warnings };
}

/** Rapport de build du flux, une ligne par mesure. */
export function feedReport(summary: FeedSummary): string[] {
  const period = validityPeriod(summary);
  const { feedStart, feedEnd, serviceDates } = summary;
  const source =
    feedStart && feedEnd
      ? "feed_info.txt"
      : feedStart || feedEnd
        ? "feed_info.txt complété par les dates de service"
        : "déduite des dates de service";
  const first = serviceDates[0];
  const last = serviceDates[serviceDates.length - 1];
  return [
    `Lignes : ${summary.lines}`,
    `Zones d'arrêt : ${summary.stopAreas}`,
    `Trajets : ${summary.trips}`,
    `Horaires : ${summary.stopTimes}`,
    `Période de validité : ${period ? `${formatPeriod(period)} (${source})` : "inconnue"}`,
    `Dates de service : ${
      first && last
        ? `${serviceDates.length}, ${formatPeriod({ start: first, end: last })}`
        : "aucune"
    }`,
  ];
}

/** Sous GitHub Actions, une annotation ::warning:: rend l'avertissement visible dans le résumé du run. */
export function warningLines(warnings: readonly string[], githubActions: boolean): string[] {
  return warnings.map((warning) =>
    githubActions ? `::warning::${warning}` : `Avertissement : ${warning}`,
  );
}
