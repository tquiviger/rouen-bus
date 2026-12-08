const SERVICE_DATE = /^(\d{4})(\d{2})(\d{2})$/;

/** Minuit UTC de la date AAAAMMJJ : sert uniquement à l'arithmétique sur les jours. */
export function serviceDateToUtc(date: string): number {
  const match = SERVICE_DATE.exec(date);
  if (!match) {
    throw new Error(`Date de service invalide : « ${date} »`);
  }
  const [, year, month, day] = match;
  const utc = Date.UTC(Number(year), Number(month) - 1, Number(day));
  if (utcToServiceDate(utc) !== date) {
    throw new Error(`Date de service invalide : « ${date} »`);
  }
  return utc;
}

export function assertServiceDate(date: string): void {
  serviceDateToUtc(date);
}

export function utcToServiceDate(utc: number): string {
  return new Date(utc).toISOString().slice(0, 10).replaceAll("-", "");
}

export function addDays(date: string, days: number): string {
  return utcToServiceDate(serviceDateToUtc(date) + days * 86_400_000);
}

/** 0 pour dimanche, 6 pour samedi. */
export function weekday(date: string): number {
  return new Date(serviceDateToUtc(date)).getUTCDay();
}
