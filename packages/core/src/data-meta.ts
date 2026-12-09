/** Nom du fichier de métadonnées des données, relatif au dossier des données. */
export const DATA_META_FILE = "meta.json";

/** Dates AAAAMMJJ, bornes incluses. */
export interface ValidityPeriod {
  start: string;
  end: string;
}

/** Fraîcheur des données servies, affichée dans le pied de page. */
export interface DataMeta {
  /** Instant ISO 8601 du build des données. */
  generatedAt: string;
  /** Période de validité du flux GTFS. null si ni feed_info.txt ni les dates de service ne la donnent. */
  validity: ValidityPeriod | null;
}
