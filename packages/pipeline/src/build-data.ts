import {
  DATA_META_FILE,
  type DataMeta,
  LINE_ROUTES_FILE,
  networkDate,
  type Route,
  SEARCH_INDEX_FILE,
  STOP_PLATFORMS_FILE,
  type StopArea,
} from "@rouen-bus/core";
import { type DataFile, type WrittenFile, writeDataFiles } from "./data-files.ts";
import { departureFiles } from "./departure-files.ts";
import {
  checkFeed,
  FEED_MINIMUMS,
  type FeedMinimums,
  type FeedSummary,
  feedReport,
  summarizeFeed,
  validityPeriod,
} from "./feed-checks.ts";
import { lineFiles } from "./line-files.ts";
import { buildLineRoutes } from "./line-routes.ts";
import { loadStopAreas } from "./load-stop-areas.ts";
import { COMMUNES_FILE, DATA_DIR, GTFS_DIR } from "./paths.ts";
import { readTable } from "./read-table.ts";
import { buildSearchIndex } from "./search-index.ts";
import { buildStopPlatforms } from "./stop-platforms.ts";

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

/** Chargé par chaque visite pour le pied de page : doit rester minuscule. */
const DATA_META_MAX_COMPRESSED_BYTES = 1_000;

/** Lu par la fonction des véhicules à son démarrage : 0,7 Ko en gzip au 8 décembre 2026. */
const LINE_ROUTES_MAX_COMPRESSED_BYTES = 5_000;

const GENERATORS: readonly Generator[] = [
  (network) => [
    {
      path: SEARCH_INDEX_FILE,
      content: buildSearchIndex(network),
      maxCompressedBytes: SEARCH_INDEX_MAX_COMPRESSED_BYTES,
    },
  ],
  departureFiles,
  (network) => [{ path: STOP_PLATFORMS_FILE, content: buildStopPlatforms(network.stopAreas) }],
  lineFiles,
  (network) => [
    {
      path: LINE_ROUTES_FILE,
      content: buildLineRoutes(network.routes),
      maxCompressedBytes: LINE_ROUTES_MAX_COMPRESSED_BYTES,
    },
  ],
];

export interface BuildDataOptions {
  gtfsDir?: string;
  communesFile?: string;
  outDir?: string;
  /** Instant du build : sa date à Paris doit tomber dans la période de validité du flux. */
  now?: Date;
  minimums?: FeedMinimums;
}

export interface BuildDataResult {
  summary: FeedSummary;
  /** Fin de flux proche : le build passe, l'avertissement doit être affiché. */
  warnings: string[];
  written: WrittenFile[];
}

async function loadNetwork(gtfsDir: string, communesFile: string): Promise<Network> {
  const routes: Route[] = [];
  for await (const route of readTable(gtfsDir, "routes")) routes.push(route);
  return { gtfsDir, routes, stopAreas: await loadStopAreas(gtfsDir, communesFile) };
}

/**
 * Génère tous les fichiers de données à partir du GTFS en cache, sans appel réseau.
 * Contrôle le flux avant toute génération : rejeté, il laisse outDir intact.
 */
export async function buildData({
  gtfsDir = GTFS_DIR,
  communesFile = COMMUNES_FILE,
  outDir = DATA_DIR,
  now = new Date(),
  minimums = FEED_MINIMUMS,
}: BuildDataOptions = {}): Promise<BuildDataResult> {
  const network = await loadNetwork(gtfsDir, communesFile);
  const summary = await summarizeFeed(network);
  const { failures, warnings } = checkFeed(summary, networkDate(now), minimums);
  if (failures.length > 0) {
    throw new Error(
      [
        "Flux GTFS rejeté, données en place conservées :",
        ...failures.map((failure) => `- ${failure}`),
        "",
        ...feedReport(summary),
      ].join("\n"),
    );
  }
  const files: DataFile[] = [];
  for (const generate of GENERATORS) files.push(...(await generate(network)));
  const meta: DataMeta = { generatedAt: now.toISOString(), validity: validityPeriod(summary) };
  files.push({
    path: DATA_META_FILE,
    content: meta,
    maxCompressedBytes: DATA_META_MAX_COMPRESSED_BYTES,
  });
  return { summary, warnings, written: await writeDataFiles(outDir, files) };
}
