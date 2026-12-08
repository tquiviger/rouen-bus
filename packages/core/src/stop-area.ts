export interface Commune {
  /** Code INSEE. */
  code: string;
  /** Nom officiel, par exemple « Le Grand-Quevilly ». */
  name: string;
}

/** Zone d'arrêt du réseau, fusionnée entre exploitants. */
export interface StopArea {
  /**
   * Identifiant stable entre deux publications du GTFS, utilisable tel quel dans une URL.
   * Dérivé du stop_id de la zone retenue comme référence (voir buildStopAreas).
   */
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** null si la zone tombe hors de tous les contours communaux versionnés. */
  commune: Commune | null;
  /** stop_id des quais, tous exploitants confondus, triés. */
  platformIds: readonly string[];
  /** route_id des lignes desservies, triés. */
  routeIds: readonly string[];
}
