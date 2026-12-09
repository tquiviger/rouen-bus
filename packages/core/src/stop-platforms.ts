/** Nom du fichier des quais par zone d'arrêt, relatif au dossier des données. */
export const STOP_PLATFORMS_FILE = "stop-platforms.json";

/**
 * stop_id des quais de chaque zone d'arrêt desservie, indexés par StopArea.id.
 * La fonction temps réel ne lit pas le GTFS : elle filtre les flux avec ce fichier.
 */
export type StopPlatforms = Readonly<Record<string, readonly string[]>>;
