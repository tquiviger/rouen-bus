import { parseGtfsTime } from "./gtfs-time.ts";
import { isServiceDate } from "./service-date.ts";

/** Ligne brute d'un fichier GTFS, indexée par nom de colonne. */
export type CsvRecord = Readonly<Record<string, string | undefined>>;

export interface Agency {
  agencyId: string;
  agencyName: string;
  agencyTimezone: string;
}

export interface FeedInfo {
  publisherName: string;
  /** Format AAAAMMJJ, inclus. Facultatif dans la spécification. */
  startDate: string | null;
  /** Format AAAAMMJJ, inclus. Facultatif dans la spécification. */
  endDate: string | null;
  version: string | null;
}

export interface Route {
  routeId: string;
  agencyId: string;
  shortName: string;
  longName: string;
  type: number;
  /** Format #RRGGBB. */
  color: string;
  /** Format #RRGGBB. */
  textColor: string;
}

export interface Trip {
  tripId: string;
  routeId: string;
  serviceId: string;
  headsign: string;
  directionId: 0 | 1 | null;
  shapeId: string | null;
}

export interface Stop {
  stopId: string;
  name: string;
  lat: number;
  lon: number;
  /** 0 : quai, 1 : zone d'arrêt (spécification GTFS). */
  locationType: number;
  parentStation: string | null;
}

export interface StopTime {
  tripId: string;
  stopId: string;
  stopSequence: number;
  /** Secondes depuis le début de la journée de service, voir parseGtfsTime. */
  arrivalTime: number | null;
  /** Secondes depuis le début de la journée de service, voir parseGtfsTime. */
  departureTime: number | null;
  /** 1 : montée interdite à cet arrêt. */
  pickupType: number;
  /** 1 : descente interdite à cet arrêt. */
  dropOffType: number;
}

/** Point d'une shape : le chemin d'un trajet est la suite de ses points par rang croissant. */
export interface ShapePoint {
  shapeId: string;
  lat: number;
  lon: number;
  sequence: number;
}

export interface Calendar {
  serviceId: string;
  /** Indexé comme Date.getUTCDay() : 0 pour dimanche, 6 pour samedi. */
  weekdays: readonly [boolean, boolean, boolean, boolean, boolean, boolean, boolean];
  /** Format AAAAMMJJ, inclus. */
  startDate: string;
  /** Format AAAAMMJJ, inclus. */
  endDate: string;
}

export interface CalendarDate {
  serviceId: string;
  /** Format AAAAMMJJ. */
  date: string;
  /** 1 : service ajouté ce jour, 2 : service retiré ce jour. */
  exceptionType: 1 | 2;
}

export interface GtfsRows {
  agency: Agency;
  feed_info: FeedInfo;
  routes: Route;
  trips: Trip;
  stops: Stop;
  stop_times: StopTime;
  shapes: ShapePoint;
  calendar: Calendar;
  calendar_dates: CalendarDate;
}

export type GtfsTable = keyof GtfsRows;

const HEX_COLOR = /^[0-9A-Fa-f]{6}$/;

function optional(record: CsvRecord, field: string): string | null {
  const value = record[field];
  return value === undefined || value === "" ? null : value;
}

function required(record: CsvRecord, field: string): string {
  const value = optional(record, field);
  if (value === null) {
    throw new Error(`champ obligatoire « ${field} » manquant`);
  }
  return value;
}

function integer(field: string, value: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    throw new Error(`« ${field} » n'est pas un entier : « ${value} »`);
  }
  return parsed;
}

function decimal(field: string, value: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error(`« ${field} » n'est pas un nombre : « ${value} »`);
  }
  return parsed;
}

function integerOr(record: CsvRecord, field: string, fallback: number): number {
  const value = optional(record, field);
  return value === null ? fallback : integer(field, value);
}

function date(record: CsvRecord, field: string): string {
  return checkedDate(field, required(record, field));
}

function optionalDate(record: CsvRecord, field: string): string | null {
  const value = optional(record, field);
  return value === null ? null : checkedDate(field, value);
}

function checkedDate(field: string, value: string): string {
  if (!isServiceDate(value)) {
    throw new Error(`« ${field} » n'est pas une date AAAAMMJJ : « ${value} »`);
  }
  return value;
}

function color(record: CsvRecord, field: string, fallback: string): string {
  const value = optional(record, field) ?? fallback;
  if (!HEX_COLOR.test(value)) {
    throw new Error(`« ${field} » n'est pas une couleur hexadécimale : « ${value} »`);
  }
  return `#${value.toUpperCase()}`;
}

function time(record: CsvRecord, field: string): number | null {
  const value = optional(record, field);
  return value === null ? null : parseGtfsTime(value);
}

function directionId(record: CsvRecord): 0 | 1 | null {
  const value = optional(record, "direction_id");
  if (value === null) return null;
  if (value === "0") return 0;
  if (value === "1") return 1;
  throw new Error(`« direction_id » doit valoir 0 ou 1 : « ${value} »`);
}

function zeroOrOne(record: CsvRecord, field: string): boolean {
  const value = required(record, field);
  if (value === "1") return true;
  if (value === "0") return false;
  throw new Error(`« ${field} » doit valoir 0 ou 1 : « ${value} »`);
}

function serviceRange(record: CsvRecord): { startDate: string; endDate: string } {
  const startDate = date(record, "start_date");
  const endDate = date(record, "end_date");
  // Comparaison lexicographique valable sur le format AAAAMMJJ.
  if (endDate < startDate) {
    throw new Error(`« end_date » précède « start_date » : « ${endDate} » < « ${startDate} »`);
  }
  return { startDate, endDate };
}

function feedRange(record: CsvRecord): { startDate: string | null; endDate: string | null } {
  const startDate = optionalDate(record, "feed_start_date");
  const endDate = optionalDate(record, "feed_end_date");
  // Comparaison lexicographique valable sur le format AAAAMMJJ.
  if (startDate !== null && endDate !== null && endDate < startDate) {
    throw new Error(
      `« feed_end_date » précède « feed_start_date » : « ${endDate} » < « ${startDate} »`,
    );
  }
  return { startDate, endDate };
}

function exceptionType(record: CsvRecord): 1 | 2 {
  const value = required(record, "exception_type");
  if (value === "1") return 1;
  if (value === "2") return 2;
  throw new Error(`« exception_type » doit valoir 1 ou 2 : « ${value} »`);
}

/**
 * Convertit une ligne brute en ligne typée, table par table.
 * Lève une erreur si une valeur obligatoire manque ou est mal formée.
 */
export const toGtfsRow: { [T in GtfsTable]: (record: CsvRecord) => GtfsRows[T] } = {
  agency: (r) => ({
    agencyId: required(r, "agency_id"),
    agencyName: required(r, "agency_name"),
    agencyTimezone: required(r, "agency_timezone"),
  }),
  feed_info: (r) => ({
    publisherName: required(r, "feed_publisher_name"),
    ...feedRange(r),
    version: optional(r, "feed_version"),
  }),
  routes: (r) => ({
    routeId: required(r, "route_id"),
    agencyId: required(r, "agency_id"),
    shortName: optional(r, "route_short_name") ?? "",
    longName: optional(r, "route_long_name") ?? "",
    type: integer("route_type", required(r, "route_type")),
    color: color(r, "route_color", "FFFFFF"),
    textColor: color(r, "route_text_color", "000000"),
  }),
  trips: (r) => ({
    tripId: required(r, "trip_id"),
    routeId: required(r, "route_id"),
    serviceId: required(r, "service_id"),
    headsign: optional(r, "trip_headsign") ?? "",
    directionId: directionId(r),
    shapeId: optional(r, "shape_id"),
  }),
  stops: (r) => ({
    stopId: required(r, "stop_id"),
    name: required(r, "stop_name"),
    lat: decimal("stop_lat", required(r, "stop_lat")),
    lon: decimal("stop_lon", required(r, "stop_lon")),
    locationType: integerOr(r, "location_type", 0),
    parentStation: optional(r, "parent_station"),
  }),
  stop_times: (r) => ({
    tripId: required(r, "trip_id"),
    stopId: required(r, "stop_id"),
    stopSequence: integer("stop_sequence", required(r, "stop_sequence")),
    arrivalTime: time(r, "arrival_time"),
    departureTime: time(r, "departure_time"),
    pickupType: integerOr(r, "pickup_type", 0),
    dropOffType: integerOr(r, "drop_off_type", 0),
  }),
  shapes: (r) => ({
    shapeId: required(r, "shape_id"),
    lat: decimal("shape_pt_lat", required(r, "shape_pt_lat")),
    lon: decimal("shape_pt_lon", required(r, "shape_pt_lon")),
    sequence: integer("shape_pt_sequence", required(r, "shape_pt_sequence")),
  }),
  calendar: (r) => ({
    serviceId: required(r, "service_id"),
    weekdays: [
      zeroOrOne(r, "sunday"),
      zeroOrOne(r, "monday"),
      zeroOrOne(r, "tuesday"),
      zeroOrOne(r, "wednesday"),
      zeroOrOne(r, "thursday"),
      zeroOrOne(r, "friday"),
      zeroOrOne(r, "saturday"),
    ],
    ...serviceRange(r),
  }),
  calendar_dates: (r) => ({
    serviceId: required(r, "service_id"),
    date: date(r, "date"),
    exceptionType: exceptionType(r),
  }),
};
