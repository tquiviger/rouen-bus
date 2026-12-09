import type { Line } from "./line.ts";

/** Fichier d'une ligne, relatif au dossier des données. */
export function lineDetailsFile(lineId: string): string {
  return `lines/${lineId}.json`;
}

/** Position dans l'ordre GeoJSON : [longitude, latitude]. */
export type LonLat = readonly [lon: number, lat: number];

/** Zone d'arrêt desservie par la ligne. */
export interface LineStopArea {
  name: string;
  /** Nom de la commune, null hors des contours communaux. */
  commune: string | null;
  /** Position de la zone d'arrêt fusionnée, arrondie à 5 décimales. */
  lat: number;
  lon: number;
  /** Correspondances : identifiants (Line.id) des autres lignes de la zone, dans l'ordre du réseau. */
  connections: readonly string[];
}

export interface Terminus {
  stopAreaId: string;
  name: string;
  commune: string | null;
}

/**
 * Trajet de la grille horaire : position du service dans LineDetails.services, position de la
 * variante dans LineDirection.variants, heure de passage au premier arrêt de la variante en
 * minutes depuis l'origine de la journée de service, puis écart en minutes avec l'arrêt
 * précédent pour chacun des arrêts suivants. Décodé par tripPassages.
 */
export type LineTrip = readonly number[];

/** Un sens de la ligne (direction_id), toutes branches et trajets partiels compris. */
export interface LineDirection {
  /** direction_id du GTFS. null si le GTFS ne le renseigne pas. */
  direction: 0 | 1 | null;
  /** Construit à partir des noms des terminus d'arrivée, par exemple « Georges Braque ou Technopôle ». */
  label: string;
  /** Terminus de départ principaux, du plus au moins fréquent. */
  from: readonly Terminus[];
  /** Terminus d'arrivée principaux, du plus au moins fréquent. */
  to: readonly Terminus[];
  /**
   * Arrêts du sens dans l'ordre du parcours, toutes variantes fusionnées : identifiants des zones
   * d'arrêt, clés de LineDetails.stopAreas. Une zone desservie deux fois par un trajet (boucle)
   * occupe deux rangs.
   */
  stops: readonly string[];
  /** Rangs de stops desservis par chaque variante, croissants. La plus fréquente en premier. */
  variants: readonly (readonly number[])[];
  /**
   * Tous services confondus, dans l'ordre des colonnes de la grille : par heure estimée au rang
   * desservi par le plus de trajets. Deux trajets qui se dépassent restent inversés à un arrêt.
   */
  trips: readonly LineTrip[];
  /**
   * Tracé du sens : polylignes distinctes de ses variantes, simplifiées à 2 m et arrondies à
   * 5 décimales. Celle d'un trajet sans shape relie ses zones d'arrêt en ligne droite.
   */
  trace: readonly (readonly LonLat[])[];
}

/** Contenu du fichier d'une ligne : parcours, grille horaire et tracé de chaque sens. */
export interface LineDetails {
  line: Line;
  /** service_id référencés par les trajets, clés de ServiceDates. */
  services: readonly string[];
  stopAreas: Readonly<Record<string, LineStopArea>>;
  /** Triés par direction_id. */
  directions: readonly LineDirection[];
}

/** Passage décodé d'un trajet : rang dans LineDirection.stops et heure en secondes. */
export interface TripPassage {
  row: number;
  /** Secondes depuis l'origine de la journée de service, à convertir par serviceTimeToInstant. */
  time: number;
}

/** Passages d'un trajet, dans l'ordre du parcours. */
export function tripPassages(direction: LineDirection, trip: LineTrip): TripPassage[] {
  const rows = direction.variants[trip[1] ?? -1];
  if (!rows) throw new Error(`Variante inconnue : ${trip[1]}`);
  if (trip.length !== rows.length + 2) {
    throw new Error(
      `Trajet de ${trip.length - 2} heures pour une variante de ${rows.length} arrêts`,
    );
  }
  let minutes = 0;
  return rows.map((row, index) => {
    minutes += trip[index + 2] ?? 0;
    return { row, time: minutes * 60 };
  });
}
