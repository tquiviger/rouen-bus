import { readFile } from "node:fs/promises";
import { join } from "node:path";
// Imports relatifs, pas `@rouen-bus/*` : voir api/stops/[stopAreaId]/realtime.ts.
import {
  LINE_ROUTES_FILE,
  STOP_PLATFORMS_FILE,
  type StopPlatforms,
} from "../../../packages/core/src/index.ts";
import {
  createLineVehiclesHandler,
  createVehicleReader,
  parseLineRoutes,
} from "../../../packages/realtime/src/index.ts";

// Produits par `pnpm data:build`, embarqués par `includeFiles` (vercel.json).
const DATA_DIR = join(process.cwd(), "apps/web/public/data");

export const GET = createLineVehiclesHandler({
  reader: createVehicleReader(),
  loadLineRoutes: async () =>
    parseLineRoutes(await readFile(join(DATA_DIR, LINE_ROUTES_FILE), "utf8")),
  loadPlatforms: async () =>
    new Map(
      Object.entries(
        JSON.parse(await readFile(join(DATA_DIR, STOP_PLATFORMS_FILE), "utf8")) as StopPlatforms,
      ),
    ),
  now: Date.now,
});
