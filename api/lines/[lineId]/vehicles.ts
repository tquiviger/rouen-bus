import { readFile } from "node:fs/promises";
import { join } from "node:path";
// Imports relatifs, pas `@rouen-bus/*` : voir api/stops/[stopAreaId]/realtime.ts.
import { LINE_ROUTES_FILE } from "../../../packages/core/src/index.ts";
import {
  createLineVehiclesHandler,
  createVehicleReader,
  parseLineRoutes,
} from "../../../packages/realtime/src/index.ts";

// Produit par `pnpm data:build`, embarqué par `includeFiles` (vercel.json).
const LINE_ROUTES_PATH = join(process.cwd(), "apps/web/public/data", LINE_ROUTES_FILE);

export const GET = createLineVehiclesHandler({
  reader: createVehicleReader(),
  loadLineRoutes: async () => parseLineRoutes(await readFile(LINE_ROUTES_PATH, "utf8")),
  now: Date.now,
});
