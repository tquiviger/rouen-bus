import { type Route, SEARCH_INDEX_FILE, type StopArea } from "@rouen-bus/core";
import { type DataFile, type WrittenFile, writeDataFiles } from "./data-files.ts";
import { departureFiles } from "./departure-files.ts";
import { lineFiles } from "./line-files.ts";
import { loadStopAreas } from "./load-stop-areas.ts";
import { COMMUNES_FILE, DATA_DIR, GTFS_DIR } from "./paths.ts";
import { readTable } from "./read-table.ts";
import { buildSearchIndex } from "./search-index.ts";

/** Données du réseau lues une seule fois et partagées par tous les générateurs. */
export interface Network {
  /** Pour les générateurs qui lisent d'autres tables, stop_times au fil de l'eau notamment. */
  gtfsDir: string;
  routes: readonly Route[];
  stopAreas: readonly StopArea[];
}

/** Produit un ou plusieurs fichiers de données à partir du réseau. */
type Generator = (network: Network) => DataFile[] | Promise<DataFile[]>;

/** Critère d'acceptation de #8 : l'index est chargé en entier au démarrage. */
const SEARCH_INDEX_MAX_COMPRESSED_BYTES = 100_000;

const GENERATORS: readonly Generator[] = [
  (network) => [
    {
      path: SEARCH_INDEX_FILE,
      content: buildSearchIndex(network),
      maxCompressedBytes: SEARCH_INDEX_MAX_COMPRESSED_BYTES,
    },
  ],
  departureFiles,
  lineFiles,
];

export interface BuildDataOptions {
  gtfsDir?: string;
  communesFile?: string;
  outDir?: string;
}

async function loadNetwork(gtfsDir: string, communesFile: string): Promise<Network> {
  const routes: Route[] = [];
  for await (const route of readTable(gtfsDir, "routes")) routes.push(route);
  return { gtfsDir, routes, stopAreas: await loadStopAreas(gtfsDir, communesFile) };
}

/** Génère tous les fichiers de données à partir du GTFS en cache, sans appel réseau. */
export async function buildData({
  gtfsDir = GTFS_DIR,
  communesFile = COMMUNES_FILE,
  outDir = DATA_DIR,
}: BuildDataOptions = {}): Promise<WrittenFile[]> {
  const network = await loadNetwork(gtfsDir, communesFile);
  const files: DataFile[] = [];
  for (const generate of GENERATORS) files.push(...(await generate(network)));
  return writeDataFiles(outDir, files);
}
