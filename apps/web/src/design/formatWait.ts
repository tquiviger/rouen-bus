const TIME_ZONE = "Europe/Paris";

const clock = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});
const dayMonth = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "2-digit",
  timeZone: TIME_ZONE,
});
// en-CA donne AAAA-MM-JJ, lisible par Date.parse.
const isoDate = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });

/** Heure d'un passage à Rouen, quel que soit le fuseau de l'appareil. */
export function formatClock(at: Date): string {
  return clock.format(at);
}

/** Nombre de jours calendaires (à Rouen) entre deux instants. */
function calendarDaysBetween(from: Date, to: Date): number {
  return Math.round(
    (Date.parse(isoDate.format(to)) - Date.parse(isoDate.format(from))) / 86_400_000,
  );
}

/** Minutes entières écoulées de `from` à `to`, tronquées vers zéro. Sert à l'attente et au retard. */
export function wholeMinutes(from: Date, to: Date): number {
  return Math.trunc((to.getTime() - from.getTime()) / 60_000);
}

/**
 * Attente avant un passage : en minutes sous une heure, puis heure de passage, précédée de
 * « demain » ou de la date quand le passage tombe un autre jour à Rouen.
 */
export function formatWait(at: Date, now: Date): string {
  const minutes = wholeMinutes(now, at);
  if (minutes < 1) return "< 1 min";
  if (minutes < 60) return `${minutes} min`;
  const days = calendarDaysBetween(now, at);
  if (days === 0) return formatClock(at);
  if (days === 1) return `demain ${formatClock(at)}`;
  return `${dayMonth.format(at)} ${formatClock(at)}`;
}
