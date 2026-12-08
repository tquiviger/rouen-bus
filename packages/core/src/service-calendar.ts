import type { Calendar, CalendarDate } from "./gtfs-rows.ts";
import { addDays, isServiceDate, weekday } from "./service-date.ts";
import { networkDate, serviceDayStart } from "./service-time.ts";

/** Journée de service en cours à un instant donné. */
export interface ServiceDay {
  /** Date de service, format AAAAMMJJ. */
  date: string;
  /** Secondes écoulées depuis le début de la journée, comparables aux horaires GTFS. */
  elapsed: number;
  services: ReadonlySet<string>;
}

/** Services actifs de chaque date, construit une fois à partir de calendar et calendar_dates. */
export interface ServiceCalendar {
  /** Services actifs à une date de service (AAAAMMJJ). */
  servicesOn(date: string): ReadonlySet<string>;
  /** Dates de circulation d'un service, dans l'ordre chronologique. */
  datesOf(serviceId: string): readonly string[];
  /**
   * Journées de service dont des trajets peuvent circuler à cet instant, dans l'ordre.
   * Inclut la veille : ses trajets dont le dernier horaire est ≥ `elapsed` sont encore en cours.
   */
  serviceDaysAt(instant: Date): readonly ServiceDay[];
}

/** Une journée ne déborde que sur le lendemain : les horaires au-delà de 48:00 sont ignorés. */
const MAX_SERVICE_DAY_SECONDS = 48 * 3600;

export function buildServiceCalendar(
  calendar: readonly Calendar[],
  calendarDates: readonly CalendarDate[],
): ServiceCalendar {
  const byDate = new Map<string, Set<string>>();
  const servicesOf = (date: string): Set<string> => {
    let services = byDate.get(date);
    if (!services) {
      services = new Set();
      byDate.set(date, services);
    }
    return services;
  };

  for (const { serviceId, weekdays, startDate, endDate } of calendar) {
    // Comparaison lexicographique valable sur le format AAAAMMJJ.
    for (let date = startDate; date <= endDate; date = addDays(date, 1)) {
      if (weekdays[weekday(date)]) servicesOf(date).add(serviceId);
    }
  }
  // Après calendar : une exception l'emporte toujours sur le service régulier.
  for (const { serviceId, date, exceptionType } of calendarDates) {
    if (exceptionType === 1) servicesOf(date).add(serviceId);
    else servicesOf(date).delete(serviceId);
  }

  const byService = new Map<string, string[]>();
  for (const date of [...byDate.keys()].sort()) {
    for (const serviceId of byDate.get(date) ?? []) {
      const dates = byService.get(serviceId);
      if (dates) dates.push(date);
      else byService.set(serviceId, [date]);
    }
  }

  const servicesOn = (date: string): ReadonlySet<string> => {
    if (!isServiceDate(date)) {
      throw new Error(`Date de service invalide : « ${date} »`);
    }
    return byDate.get(date) ?? new Set();
  };

  return {
    servicesOn,
    datesOf: (serviceId) => byService.get(serviceId) ?? [],
    serviceDaysAt: (instant) => {
      const today = networkDate(instant);
      // Le lendemain sert le soir du passage à l'heure d'été, où sa journée commence à 23:00.
      return [addDays(today, -1), today, addDays(today, 1)]
        .map((date) => ({
          date,
          elapsed: (instant.getTime() - serviceDayStart(date)) / 1000,
          services: servicesOn(date),
        }))
        .filter(
          (day) =>
            day.elapsed >= 0 && day.elapsed < MAX_SERVICE_DAY_SECONDS && day.services.size > 0,
        );
    },
  };
}
