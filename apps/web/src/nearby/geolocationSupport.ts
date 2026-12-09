type GeolocationHost = {
  isSecureContext?: boolean;
  navigator?: { geolocation?: unknown };
};

/**
 * Le navigateur peut situer l'usager : géolocalisation présente, en contexte sécurisé (HTTPS ou
 * localhost). Module à part : l'accueil l'importe sans charger l'écran des arrêts à proximité.
 */
export function isGeolocationAvailable(host: GeolocationHost = globalThis): boolean {
  return host.isSecureContext === true && host.navigator?.geolocation !== undefined;
}
