/** Modes que l'interface distingue. Le train et les autres modes GTFS tombent dans « other ». */
export type LineMode = "metro" | "tram" | "bus" | "ferry" | "other";

/** Ligne du réseau, telle que l'affiche l'interface. */
export interface Line {
  /** Identifiant utilisable tel quel dans une URL, dérivé du route_id. */
  id: string;
  /** Par exemple « F1 », « T4 », « 10 » ou « Métro ». */
  shortName: string;
  longName: string;
  /** Format #RRGGBB. */
  color: string;
  /** Format #RRGGBB. */
  textColor: string;
  mode: LineMode;
}
