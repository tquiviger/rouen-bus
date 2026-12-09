import { fileURLToPath } from "node:url";

/** URL stable data.gouv.fr du GTFS Astuce : elle redirige vers le fichier publié par Cityway. */
export const GTFS_FEED_URL =
  "https://www.data.gouv.fr/api/1/datasets/r/c0ebcf01-954a-4d24-b2d8-a00333ffe937";

/** Dossier local du GTFS décompressé, ignoré par Git. */
export const GTFS_DIR = fileURLToPath(new URL("../.cache/gtfs", import.meta.url));

/** Contours communaux simplifiés, versionnés, régénérés par `pnpm data:communes`. */
export const COMMUNES_FILE = fileURLToPath(new URL("../data/communes.geojson", import.meta.url));

/** Données générées par `pnpm data:build`, servies par le front sous DATA_BASE_URL. Ignoré par Git. */
export const DATA_DIR = fileURLToPath(new URL("../../../apps/web/public/data", import.meta.url));
