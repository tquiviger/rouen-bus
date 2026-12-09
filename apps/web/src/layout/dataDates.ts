import { NETWORK_TIME_ZONE } from "@rouen-bus/core";

const instantDate = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "long",
  timeZone: NETWORK_TIME_ZONE,
});

// Une date AAAAMMJJ n'a pas de fuseau : minuit UTC, formaté en UTC, garde le bon jour.
const serviceDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" });

const isoDate = new Intl.DateTimeFormat("en-CA", { timeZone: NETWORK_TIME_ZONE });

// Intl écrit « 1 décembre ».
const firstOfMonth = (date: string) => date.replace(/^1 /, "1er ");

/** Date des données (`generatedAt`, ISO 8601) en toutes lettres, à l'heure de Paris. */
export function formatDataDate(generatedAt: string): string {
  return firstOfMonth(instantDate.format(new Date(generatedAt)));
}

/** Date AAAAMMJJ du GTFS en toutes lettres. */
export function formatServiceDate(date: string): string {
  return firstOfMonth(
    serviceDate.format(
      Date.UTC(Number(date.slice(0, 4)), Number(date.slice(4, 6)) - 1, Number(date.slice(6, 8))),
    ),
  );
}

/** Jour de l'instant à Paris, en AAAAMMJJ : comparable aux bornes de la période de validité. */
export function parisDate(instant: Date): string {
  return isoDate.format(instant).replaceAll("-", "");
}
