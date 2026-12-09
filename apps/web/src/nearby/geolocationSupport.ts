type GeolocationHost = {
  isSecureContext?: boolean;
  navigator?: { geolocation?: unknown };
};

/** « insecure » : page servie hors HTTPS (et hors localhost), où le navigateur refuse la position. */
export type GeolocationSupport = "available" | "insecure" | "missing";

/** Module à part : l'accueil l'importe sans charger l'écran des arrêts à proximité. */
export function geolocationSupport(host: GeolocationHost = globalThis): GeolocationSupport {
  if (host.isSecureContext !== true) return "insecure";
  return host.navigator?.geolocation === undefined ? "missing" : "available";
}

/** Le navigateur peut situer l'usager : géolocalisation présente, en contexte sécurisé. */
export function isGeolocationAvailable(host: GeolocationHost = globalThis): boolean {
  return geolocationSupport(host) === "available";
}
