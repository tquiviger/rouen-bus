const SERVICE_DATE = /^(\d{4})(\d{2})(\d{2})$/;
const DAY_MS = 86_400_000;

function toUtc(date: string): number | null {
  const match = SERVICE_DATE.exec(date);
  if (!match) return null;
  const [, year, month, day] = match;
  const utc = Date.UTC(Number(year), Number(month) - 1, Number(day));
  // Date.UTC accepte le 31 février : le retour au format écarte ces dates.
  return fromUtc(utc) === date ? utc : null;
}

function fromUtc(utc: number): string {
  return new Date(utc).toISOString().slice(0, 10).replaceAll("-", "");
}

/** Vrai pour une date AAAAMMJJ existante du calendrier. */
export function isServiceDate(date: string): boolean {
  return toUtc(date) !== null;
}

/** Minuit UTC de la date AAAAMMJJ : sert uniquement à l'arithmétique sur les jours. */
export function serviceDateToUtc(date: string): number {
  const utc = toUtc(date);
  if (utc === null) {
    throw new Error(`Date de service invalide : « ${date} »`);
  }
  return utc;
}

export function addDays(date: string, days: number): string {
  return fromUtc(serviceDateToUtc(date) + days * DAY_MS);
}

/** 0 pour dimanche, 6 pour samedi. */
export function weekday(date: string): number {
  return new Date(serviceDateToUtc(date)).getUTCDay();
}
