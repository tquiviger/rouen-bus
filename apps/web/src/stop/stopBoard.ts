import {
  addDays,
  buildServiceCalendar,
  type DepartureGroup,
  type Line,
  networkDate,
  type ServiceDates,
  type StopDepartures,
  serviceTimeToInstant,
} from "@rouen-bus/core";
import { headsignLabel } from "./headsignLabel.ts";
import type { Predict } from "./realtimeJoin.ts";

/** Passages affichés par sens dans la vue « Par ligne ». */
export const DEPARTURES_PER_ROW = 3;
/** Passages affichés dans la vue « Par heure ». */
export const DEPARTURES_BY_TIME = 30;
/** Au-delà, un sens sans passage n'est plus affiché. */
export const HORIZON_DAYS = 7;
/** Part minimale des départs d'un sens pour que son terminus entre dans le libellé du sens. */
const MAIN_BRANCH_SHARE = 0.1;
/** Attente à partir de laquelle un premier passage de la journée signale une fin de service. */
const SERVICE_ENDED_WAIT_MS = 60 * 60_000;
/** Avec le temps réel, un passage dont l'horaire est dépassé depuis moins longtemps peut être à venir. */
const LATE_LOOKBACK_SECONDS = 60 * 60;

/** Passage à venir, théorique ou temps réel. */
export type UpcomingDeparture = {
  /** Avec tripId, stopId et stopSequence : clé de jointure avec le temps réel. */
  serviceDate: string;
  tripId: string;
  /** Quai. */
  stopId: string;
  stopSequence: number;
  scheduledAt: Date;
  /** Heure prévue par le temps réel, null pour un passage théorique. */
  realtimeAt: Date | null;
  /** Trajet supprimé ou quai non desservi : affiché à son horaire, marqué « supprimé ». */
  cancelled: boolean;
  /** Girouette nettoyée par headsignLabel. */
  terminus: string;
};

export type DirectionRow = {
  direction: 0 | 1 | null;
  /** Terminus principaux du sens : « Georges Braque ou Technopôle ». */
  label: string;
  departures: readonly UpcomingDeparture[];
  /** Le prochain passage est le premier de sa journée de service, dans une heure ou plus. */
  serviceEnded: boolean;
};

/**
 * Pourquoi une ligne n'a qu'un sens ici. « startingPoint » : l'arrêt est le premier du trajet,
 * l'autre sens y a son terminus (ses arrivées ne sont pas des départs).
 */
export type SingleDirection = "startingPoint" | "oneWay";

export type LineBlock = {
  line: Line;
  rows: readonly DirectionRow[];
  singleDirection: SingleDirection | null;
};

export type TimedDeparture = UpcomingDeparture & { line: Line; direction: 0 | 1 | null };

export type StopBoard = {
  /** Dans l'ordre du réseau. */
  lines: readonly LineBlock[];
  /** Tous sens confondus, triés par heure de passage. */
  byTime: readonly TimedDeparture[];
  /** « empty » : aucun passage dans les HORIZON_DAYS jours. */
  status: "running" | "serviceEnded" | "empty";
};

export type StopBoardInput = {
  departures: StopDepartures;
  serviceDates: ServiceDates;
  /** Index de recherche : l'ordre du tableau est l'ordre du réseau. */
  lines: readonly Line[];
};

type Row = {
  line: Line;
  direction: 0 | 1 | null;
  label: string;
  groups: readonly { group: DepartureGroup; terminus: string }[];
};

const DIRECTION_ORDER = [0, 1, null] as const;

/** Heure de passage affichée : la prévision temps réel quand elle existe. */
export function departureTime(departure: UpcomingDeparture): Date {
  return departure.realtimeAt ?? departure.scheduledAt;
}

const byDepartureTime = (a: UpcomingDeparture, b: UpcomingDeparture) =>
  departureTime(a).getTime() - departureTime(b).getTime();

/** Terminus qui reçoivent au moins MAIN_BRANCH_SHARE des départs, du plus servi au moins servi. */
function directionLabel(groups: readonly { group: DepartureGroup; terminus: string }[]): string {
  const counts = new Map<string, number>();
  let total = 0;
  for (const { group, terminus } of groups) {
    counts.set(terminus, (counts.get(terminus) ?? 0) + group.departures.length);
    total += group.departures.length;
  }
  const ranked = [...counts].sort(
    ([a, countA], [b, countB]) => countB - countA || a.localeCompare(b, "fr"),
  );
  const main = ranked.filter(([, count]) => count >= total * MAIN_BRANCH_SHARE);
  return (main.length > 0 ? main : ranked.slice(0, 1)).map(([terminus]) => terminus).join(" ou ");
}

function singleDirection(groups: readonly DepartureGroup[]): SingleDirection | null {
  const directions = new Set(groups.map((group) => group.direction));
  if (directions.size !== 1 || directions.has(null)) return null;
  // Le GTFS du réseau numérote les arrêts d'un trajet à partir de 1.
  const startsHere = groups.every((group) =>
    group.departures.every(([, , , stopSequence]) => stopSequence <= 1),
  );
  return startsHere ? "startingPoint" : "oneWay";
}

/** Premier indice dont l'horaire est ≥ seconds (départs triés par heure). */
function firstIndexAtOrAfter(group: DepartureGroup, seconds: number): number {
  let low = 0;
  let high = group.departures.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((group.departures[middle]?.[0] ?? 0) < seconds) low = middle + 1;
    else high = middle;
  }
  return low;
}

type ServiceDayWindow = {
  date: string;
  /** Secondes depuis l'origine de la journée de service, comparables aux horaires GTFS. */
  elapsed: number;
  /** Par position dans StopDepartures.services. */
  active: readonly boolean[];
};

/**
 * Prépare une fois les données d'un arrêt, puis calcule le tableau des passages à un instant.
 * La fonction rendue se rappelle à chaque minute sans tout recalculer. Avec `predict`, l'heure
 * prévue remplace l'horaire, un passage supprimé reste à son horaire, et chaque liste est triée
 * par heure de passage.
 */
export function createStopBoard({
  departures,
  serviceDates,
  lines,
}: StopBoardInput): (now: Date, predict?: Predict) => StopBoard {
  const calendar = buildServiceCalendar(
    [],
    Object.entries(serviceDates).flatMap(([serviceId, dates]) =>
      dates.map((date) => ({ serviceId, date, exceptionType: 1 as const })),
    ),
  );

  const blocks: { line: Line; rows: Row[]; singleDirection: SingleDirection | null }[] = [];
  for (const line of lines) {
    const lineGroups = departures.groups.filter((group) => group.line === line.id);
    if (lineGroups.length === 0) continue;
    const rows: Row[] = [];
    for (const direction of DIRECTION_ORDER) {
      const groups = lineGroups
        .filter((group) => group.direction === direction)
        .map((group) => ({ group, terminus: headsignLabel(group.headsign) }));
      if (groups.length > 0) rows.push({ line, direction, label: directionLabel(groups), groups });
    }
    blocks.push({ line, rows, singleDirection: singleDirection(lineGroups) });
  }

  return (now, predict) => {
    const lookback = predict ? LATE_LOOKBACK_SECONDS : 0;
    const today = networkDate(now);
    // La veille en tête : ses trajets après minuit (horaires ≥ 24:00) peuvent être à venir.
    const days: ServiceDayWindow[] = Array.from({ length: HORIZON_DAYS + 2 }, (_, offset) => {
      const date = addDays(today, offset - 1);
      const active = calendar.servicesOn(date);
      return {
        date,
        elapsed: (now.getTime() - serviceTimeToInstant(date, 0).getTime()) / 1000,
        active: departures.services.map((serviceId) => active.has(serviceId)),
      };
    });

    /** Jusqu'à `limit` passages à venir du sens, triés, et s'il s'agit d'une fin de service. */
    function upcoming(row: Row, limit: number): { list: UpcomingDeparture[]; ended: boolean } {
      const found: { departure: UpcomingDeparture; time: number; day: ServiceDayWindow }[] = [];
      let filledOn: number | null = null;
      for (const [dayIndex, day] of days.entries()) {
        // Les horaires après minuit d'une journée chevauchent le début de la suivante : on la lit
        // encore, pas au-delà.
        if (filledOn !== null && dayIndex > filledOn + 1) break;
        if (filledOn === null && found.length >= limit) filledOn = dayIndex - 1;
        for (const { group, terminus } of row.groups) {
          let taken = 0;
          const start = firstIndexAtOrAfter(group, day.elapsed - lookback);
          for (let i = start; i < group.departures.length; i++) {
            const departure = group.departures[i];
            if (!departure || !day.active[departure[1]]) continue;
            const [time, , tripId, stopSequence] = departure;
            const scheduledAt = serviceTimeToInstant(day.date, time);
            const key = {
              serviceDate: day.date,
              tripId,
              stopId: group.stopId,
              stopSequence,
              scheduledAt,
            };
            const prediction = predict?.(key) ?? null;
            const cancelled = prediction !== null && "cancelled" in prediction;
            const realtimeAt =
              prediction !== null && "realtimeAt" in prediction ? prediction.realtimeAt : null;
            if ((realtimeAt ?? scheduledAt).getTime() < now.getTime()) continue;
            found.push({ time, day, departure: { ...key, realtimeAt, cancelled, terminus } });
            if (++taken === limit) break;
          }
        }
      }
      found.sort((a, b) => byDepartureTime(a.departure, b.departure));
      const next = found[0];
      const ended =
        next !== undefined &&
        departureTime(next.departure).getTime() - now.getTime() >= SERVICE_ENDED_WAIT_MS &&
        !row.groups.some(({ group }) =>
          group.departures.some(([time, service]) => time < next.time && next.day.active[service]),
        );
      return { list: found.slice(0, limit).map(({ departure }) => departure), ended };
    }

    const lineBlocks: LineBlock[] = [];
    const byTime: TimedDeparture[] = [];
    for (const block of blocks) {
      const rows: DirectionRow[] = [];
      for (const row of block.rows) {
        const { list, ended } = upcoming(row, Math.max(DEPARTURES_PER_ROW, DEPARTURES_BY_TIME));
        if (list.length === 0) continue;
        rows.push({
          direction: row.direction,
          label: row.label,
          departures: list.slice(0, DEPARTURES_PER_ROW),
          serviceEnded: ended,
        });
        for (const departure of list) {
          byTime.push({ ...departure, line: block.line, direction: row.direction });
        }
      }
      if (rows.length > 0) {
        lineBlocks.push({ line: block.line, rows, singleDirection: block.singleDirection });
      }
    }
    byTime.sort(byDepartureTime);

    const allRows = lineBlocks.flatMap((block) => block.rows);
    return {
      lines: lineBlocks,
      byTime: byTime.slice(0, DEPARTURES_BY_TIME),
      status:
        allRows.length === 0
          ? "empty"
          : allRows.every((row) => row.serviceEnded)
            ? "serviceEnded"
            : "running",
    };
  };
}
