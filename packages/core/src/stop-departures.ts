/** Fichier partagé des dates de circulation de chaque service, relatif au dossier des données. */
export const SERVICE_DATES_FILE = "service-dates.json";

/** Fichier des départs d'une zone d'arrêt, relatif au dossier des données. */
export function stopDeparturesFile(stopAreaId: string): string {
  return `departures/${stopAreaId}.json`;
}

/**
 * Départ théorique : heure en secondes depuis l'origine de la journée de service (horaire GTFS,
 * peut dépasser 24 h, à convertir par serviceTimeToInstant), position du service dans
 * StopDepartures.services, trip_id, stop_sequence. Un trajet en boucle peut passer deux fois au
 * même quai : la jointure temps réel se fait sur (trip_id, stop_id, stop_sequence).
 */
export type Departure = readonly [
  time: number,
  service: number,
  tripId: string,
  stopSequence: number,
];

/** Départs d'une ligne, dans un sens, sous une même girouette, depuis un même quai. */
export interface DepartureGroup {
  /** Identifiant de la ligne (Line.id). */
  line: string;
  /** direction_id du GTFS. null si le GTFS ne le renseigne pas. */
  direction: 0 | 1 | null;
  /** trip_headsign brut, par exemple « Boulingrin ROUEN ». */
  headsign: string;
  /** stop_id du quai : avec le trip_id, clé de jointure avec le temps réel. */
  stopId: string;
  /** Triés par heure. */
  departures: readonly Departure[];
}

/**
 * Contenu du fichier des départs d'une zone d'arrêt, tous services du GTFS confondus.
 * Toute zone d'arrêt a son fichier, éventuellement sans groupe.
 */
export interface StopDepartures {
  stopAreaId: string;
  /** service_id référencés par les départs, clés de ServiceDates. */
  services: readonly string[];
  /** Dans l'ordre du réseau des lignes, puis par sens, girouette et quai. */
  groups: readonly DepartureGroup[];
}

/** Dates de circulation (AAAAMMJJ, croissantes) de chaque service_id. */
export type ServiceDates = Readonly<Record<string, readonly string[]>>;
