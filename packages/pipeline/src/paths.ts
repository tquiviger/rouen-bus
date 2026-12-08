import { fileURLToPath } from "node:url";

/** URL stable data.gouv.fr du GTFS Astuce : elle redirige vers le fichier publié par Cityway. */
export const GTFS_FEED_URL =
  "https://www.data.gouv.fr/api/1/datasets/r/c0ebcf01-954a-4d24-b2d8-a00333ffe937";

/** Dossier local du GTFS décompressé, ignoré par Git. */
export const GTFS_DIR = fileURLToPath(new URL("../.cache/gtfs", import.meta.url));
