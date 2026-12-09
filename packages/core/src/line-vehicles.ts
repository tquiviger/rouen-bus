import type { RealtimeStatus } from "./realtime-status.ts";

/** Nom du fichier des route_id par ligne, relatif au dossier des données. */
export const LINE_ROUTES_FILE = "line-routes.json";

/** Ce que la fonction des véhicules doit savoir d'une ligne pour filtrer les flux. */
export interface LineRoutes {
  /** agency_id du GTFS (« TCAR », « TAE »...), aussi nom de l'exploitant dans l'API des flux. */
  operator: string;
  /** route_id du GTFS, tels que les flux GTFS-RT les publient (« TCAR:90 »). */
  routeIds: readonly string[];
}

/**
 * Exploitant et route_id de chaque ligne, indexés par Line.id.
 * La fonction des véhicules ne lit pas le GTFS : elle filtre les flux avec ce fichier.
 */
export type LineRoutesMap = Readonly<Record<string, LineRoutes>>;

/** URL des véhicules d'une ligne, servie par la fonction `api/`. */
export function lineVehiclesUrl(lineId: string): string {
  return `/api/lines/${encodeURIComponent(lineId)}/vehicles`;
}

/** `VehicleStopStatus` de GTFS-RT : arrêté au quai, sur le point d'y arriver, ou en route. */
export type VehicleStopStatus = "STOPPED_AT" | "INCOMING_AT" | "IN_TRANSIT_TO";

/** Véhicule en circulation sur la ligne, à sa dernière position connue. */
export interface LineVehicle {
  vehicle_id: string;
  trip_id: string;
  /** Sens du trajet, comme `direction_id` du GTFS. */
  direction_id: 0 | 1;
  /** Arrondie à 5 décimales (environ 1 m). */
  lat: number;
  lon: number;
  /** Cap en degrés, null si le flux ne le publie pas. */
  bearing: number | null;
  /**
   * Heure du relevé, en secondes POSIX, jamais postérieure à `generated_at` : une heure dans
   * le futur est ramenée à celle du serveur.
   */
  timestamp: number;
  /**
   * Zone d'arrêt courante. null : le flux ne publie pas de quai, ce quai est inconnu, ou la
   * correspondance des quais est illisible. Champ ajouté après coup : un client mis en cache
   * avant lui l'ignore.
   */
  current_stop: CurrentStopArea | null;
}

/** Zone d'arrêt où le véhicule est arrêté, ou vers laquelle il roule. */
export interface CurrentStopArea {
  /** StopArea.id, le même que dans l'index de recherche. */
  stop_area_id: string;
  status: VehicleStopStatus;
}

/** État du flux VehiclePositions de l'exploitant de la ligne. */
export interface LineVehicleFeed {
  operator: string;
  ok: boolean;
  /** Horodatage d'en-tête du flux, en secondes POSIX. null si le flux est en échec ou ne le publie pas. */
  timestamp: number | null;
  /** Âge des données au moment de la réponse, en secondes. null si l'horodatage manque. */
  age: number | null;
}

/** Réponse de `GET /api/lines/{lineId}/vehicles`. */
export interface LineVehicles {
  /** Heure de génération de la réponse, en secondes POSIX. */
  generated_at: number;
  /** false : l'exploitant de la ligne ne publie pas de positions (TAE). */
  covered: boolean;
  /**
   * État du flux au moment de la réponse, « unavailable » pour une ligne non couverte.
   * « stale » aussi quand le flux n'a pas d'horodatage ou publie des véhicules sans route_id :
   * des véhicules de la ligne peuvent alors manquer.
   */
  status: RealtimeStatus;
  /** null pour une ligne non couverte. */
  feed: LineVehicleFeed | null;
  /** Les positions de plus de 2 minutes, comptées sur l'horloge du serveur, sont retirées. */
  vehicles: LineVehicle[];
}
