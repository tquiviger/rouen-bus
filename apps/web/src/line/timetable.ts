import {
  addDays,
  type LineDetails,
  type LineDirection,
  type LineTrip,
  networkDate,
  type ServiceDates,
  serviceTimeToInstant,
  tripPassages,
} from "@rouen-bus/core";
import { formatClock } from "../design/formatWait.ts";

/** Passage d'un trajet à un arrêt de la grille. */
export type TimetableCell = {
  /** Instant du passage, en millisecondes. */
  at: number;
  /** Heure de Paris, « 00:21 » pour un horaire GTFS 24:21. */
  label: string;
};

export type TimetableTerminus = {
  /** null quand les trajets de la grille vont tous au même terminus. */
  letter: string | null;
  name: string;
};

/** Colonne de la grille : un trajet. */
export type TimetableColumn = {
  /** Terminus d'arrivée du trajet. */
  terminus: TimetableTerminus;
  /** « 7 h » sur la première colonne partant dans une nouvelle heure, null sinon. */
  hour: string | null;
};

/** Ligne de la grille : un rang d'arrêt du sens. */
export type TimetableRow = {
  rank: number;
  stopAreaId: string;
  name: string;
  commune: string | null;
  /** Une cellule par colonne, null quand le trajet ne dessert pas l'arrêt. */
  cells: (TimetableCell | null)[];
};

export type Timetable = {
  /** Date de service, AAAAMMJJ. */
  date: string;
  columns: TimetableColumn[];
  rows: TimetableRow[];
  /** Légende des lettres, du terminus le plus desservi au moins desservi. Vide sans lettre. */
  termini: TimetableTerminus[];
};

/** Trajets d'un sens dont le service circule à la date, dans l'ordre des colonnes. */
function tripsOn(
  details: LineDetails,
  direction: LineDirection,
  serviceDates: ServiceDates,
  date: string,
): LineTrip[] {
  const active = new Set(
    details.services.flatMap((serviceId, index) =>
      serviceDates[serviceId]?.includes(date) ? [index] : [],
    ),
  );
  return direction.trips.filter((trip) => active.has(trip[0] ?? -1));
}

/** Grille horaire d'un sens pour une date de service : trajets des services qui circulent ce jour. */
export function buildTimetable(
  details: LineDetails,
  directionIndex: number,
  serviceDates: ServiceDates,
  date: string,
): Timetable {
  const direction = details.directions[directionIndex];
  if (!direction) return { date, columns: [], rows: [], termini: [] };
  const trips = tripsOn(details, direction, serviceDates, date)
    .map((trip) => tripPassages(direction, trip))
    .filter((passages) => passages.length > 0);

  // Beaucoup de passages tombent à la même minute : le formatage Intl est coûteux.
  const labels = new Map<number, string>();
  const cellAt = (seconds: number): TimetableCell => {
    const at = serviceTimeToInstant(date, seconds).getTime();
    let label = labels.get(at);
    if (label === undefined) {
      label = formatClock(new Date(at));
      labels.set(at, label);
    }
    return { at, label };
  };

  const rows: TimetableRow[] = direction.stops.map((stopAreaId, rank) => {
    const area = details.stopAreas[stopAreaId];
    return {
      rank,
      stopAreaId,
      name: area?.name ?? stopAreaId,
      commune: area?.commune ?? null,
      cells: trips.map(() => null),
    };
  });

  const lettered = letteredTermini(details, direction);
  let previousHour: string | null = null;
  const columns = trips.map((passages, column) => {
    for (const { row, time } of passages) {
      const cells = rows[row]?.cells;
      if (cells) cells[column] = cellAt(time);
    }
    // Colonnes triées à un arrêt de référence : l'heure de départ peut reculer d'une colonne à l'autre.
    const hour = `${Number(cellAt(passages[0]?.time ?? 0).label.slice(0, 2))} h`;
    const isNewHour = hour !== previousHour;
    previousHour = hour;
    const terminusId = direction.stops[passages.at(-1)?.row ?? -1] ?? "";
    return { terminusId, hour: isNewHour ? hour : null };
  });

  const present = new Set(columns.map((column) => column.terminusId));
  const withLetters = present.size > 1;
  const terminusOf = (id: string): TimetableTerminus => {
    const terminus = lettered.get(id);
    return {
      letter: withLetters ? (terminus?.letter ?? null) : null,
      name: terminus?.name ?? details.stopAreas[id]?.name ?? id,
    };
  };

  return {
    date,
    rows,
    termini: withLetters
      ? [...lettered.keys()].filter((id) => present.has(id)).map(terminusOf)
      : [],
    columns: columns.map(({ terminusId, hour }) => ({ terminus: terminusOf(terminusId), hour })),
  };
}

/**
 * Lettres des terminus d'un sens, identiques pour toutes les dates : terminus principaux dans
 * l'ordre du fichier de ligne, puis les autres par nom. Au-delà de Z, pas de lettre.
 */
function letteredTermini(
  details: LineDetails,
  direction: LineDirection,
): Map<string, TimetableTerminus> {
  const ids = new Set(direction.variants.map((rows) => direction.stops[rows.at(-1) ?? -1]));
  const main = direction.to.map((terminus) => terminus.stopAreaId);
  const rank = (id: string) => (main.includes(id) ? main.indexOf(id) : main.length);
  const nameOf = (id: string) => details.stopAreas[id]?.name ?? id;
  const sorted = [...ids]
    .filter((id) => id !== undefined)
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        nameOf(a).localeCompare(nameOf(b), "fr") ||
        (a < b ? -1 : a > b ? 1 : 0),
    );
  return new Map(
    sorted.map((id, index) => [
      id,
      { letter: index < 26 ? String.fromCharCode(65 + index) : null, name: nameOf(id) },
    ]),
  );
}

/** Date saisie ramenée dans les bornes du sélecteur, qu'un clavier peut dépasser. */
export function clampDate(date: string, range: { min: string; max: string } | null): string {
  if (!range) return date;
  if (date < range.min) return range.min;
  if (date > range.max) return range.max;
  return date;
}

/** Millisecondes jusqu'au début de la minute suivante, pour rafraîchir à la minute pile. */
export function delayToNextMinute(now: Date): number {
  return 60_000 - (now.getTime() % 60_000);
}

/**
 * Colonne du prochain passage de chaque ligne de la grille, null s'il n'y en a plus. Une grille
 * d'une date à venir n'en a pas : ses passages ne sont pas les prochains.
 */
export function nextPassageColumns(timetable: Timetable, now: Date): (number | null)[] {
  const nowMs = now.getTime();
  const isCurrent = timetable.date <= networkDate(now);
  return timetable.rows.map(({ cells }) => {
    if (!isCurrent) return null;
    // Deux trajets peuvent se dépasser : le plus tôt n'est pas forcément le plus à gauche.
    let next: number | null = null;
    cells.forEach((cell, column) => {
      if (!cell || cell.at < nowMs) return;
      const best = next === null ? undefined : cells[next];
      if (!best || cell.at < best.at) next = column;
    });
    return next;
  });
}

/**
 * Date de service affichée par défaut : la veille tant qu'un de ses trajets d'après minuit
 * reste à venir, sinon la date du jour à Paris.
 */
export function defaultTimetableDate(
  details: LineDetails,
  serviceDates: ServiceDates,
  now: Date,
): string {
  const today = networkDate(now);
  const yesterday = addDays(today, -1);
  const yesterdayRunning = details.directions.some((direction) =>
    tripsOn(details, direction, serviceDates, yesterday).some((trip) => {
      const arrival = tripPassages(direction, trip).at(-1)?.time ?? 0;
      return serviceTimeToInstant(yesterday, arrival).getTime() >= now.getTime();
    }),
  );
  return yesterdayRunning ? yesterday : today;
}

/** Première et dernière date de circulation des services, bornes du sélecteur de date. */
export function feedDateRange(serviceDates: ServiceDates): { min: string; max: string } | null {
  let min: string | undefined;
  let max: string | undefined;
  for (const dates of Object.values(serviceDates)) {
    const first = dates[0];
    const last = dates.at(-1);
    if (first !== undefined && (min === undefined || first < min)) min = first;
    if (last !== undefined && (max === undefined || last > max)) max = last;
  }
  return min === undefined || max === undefined ? null : { min, max };
}
