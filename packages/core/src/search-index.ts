import type { Line } from "./line.ts";

/** Préfixe d'URL des fichiers de données générés par le pipeline. */
export const DATA_BASE_URL = "/data";

/** Nom du fichier de l'index, relatif au dossier des données. */
export const SEARCH_INDEX_FILE = "search-index.json";

/** Zone d'arrêt réduite à ce que la recherche affiche et compare. */
export interface SearchStopArea {
  /** Identifiant de la zone d'arrêt (StopArea.id). */
  id: string;
  name: string;
  /** Nom de la commune. null si la zone tombe hors des contours communaux versionnés. */
  commune: string | null;
  /**
   * Positions dans SearchIndex.lines, croissantes : donc dans l'ordre du réseau.
   * Valables dans ce fichier seulement : les autres fichiers de données référencent Line.id.
   */
  lines: readonly number[];
  /** Position de la zone de référence (StopArea.lat), arrondie à 5 décimales, soit environ 1 m. */
  lat: number;
  lon: number;
}

/** Contenu de l'index de recherche, chargé en entier par le navigateur. */
export interface SearchIndex {
  /** Lignes desservant au moins une zone d'arrêt, dans l'ordre du réseau : Métro, T, F, numérotées, autres. */
  lines: readonly Line[];
  stopAreas: readonly SearchStopArea[];
}
