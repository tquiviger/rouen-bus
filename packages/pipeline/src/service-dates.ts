import type { ServiceCalendar, ServiceDates } from "@rouen-bus/core";

/** Dates de circulation des services donnés, clés triées. Un service sans date garde une liste vide. */
export function buildServiceDates(
  calendar: ServiceCalendar,
  serviceIds: Iterable<string>,
): ServiceDates {
  return Object.fromEntries(
    [...new Set(serviceIds)]
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      .map((serviceId) => [serviceId, calendar.datesOf(serviceId)]),
  );
}
