import { readFile } from "node:fs/promises";
import { join } from "node:path";
// Imports relatifs, pas `@rouen-bus/*` : Vercel compile ces sources en .js, mais l'`exports`
// des packages pointe vers src/index.ts, absent de la fonction déployée.
import { STOP_PLATFORMS_FILE } from "../../../packages/core/src/index.ts";
import {
  createRealtimeReader,
  createStopRealtimeHandler,
  parseStopPlatforms,
} from "../../../packages/realtime/src/index.ts";

// Produit par `pnpm data:build`, embarqué par `includeFiles` (vercel.json). Le dossier courant
// est la racine du dépôt en local comme dans la fonction déployée.
const STOP_PLATFORMS_PATH = join(process.cwd(), "apps/web/public/data", STOP_PLATFORMS_FILE);

export const GET = createStopRealtimeHandler({
  reader: createRealtimeReader(),
  loadPlatforms: async () => parseStopPlatforms(await readFile(STOP_PLATFORMS_PATH, "utf8")),
  now: Date.now,
});
