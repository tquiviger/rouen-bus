import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LINE_ROUTES_FILE, STOP_PLATFORMS_FILE } from "@rouen-bus/core";
import react from "@vitejs/plugin-react";
import type { Plugin, ViteDevServer } from "vite";
import { defineConfig } from "vitest/config";
import { absoluteOgImage, readDataMeta } from "./build-time/buildTime.ts";
import { serviceWorkerPlugin } from "./build-time/serviceWorkerPlugin.ts";

type RealtimeHandler = (request: Request) => Promise<Response>;

/** Ce que le plugin utilise de packages/realtime, chargé à la première requête. */
type RealtimeModule = {
  createRealtimeReader(): unknown;
  createStopRealtimeHandler(options: {
    reader: unknown;
    loadPlatforms: () => Promise<ReadonlyMap<string, readonly string[]>>;
    now: () => number;
  }): RealtimeHandler;
  createVehicleReader(): unknown;
  parseLineRoutes(json: string): ReadonlyMap<string, unknown>;
  parseStopPlatforms(json: string): ReadonlyMap<string, readonly string[]>;
  createLineVehiclesHandler(options: {
    reader: unknown;
    loadLineRoutes: () => Promise<ReadonlyMap<string, unknown>>;
    loadPlatforms: () => Promise<ReadonlyMap<string, readonly string[]>>;
    now: () => number;
  }): RealtimeHandler;
};

async function createDevRealtimeHandler(server: ViteDevServer): Promise<RealtimeHandler> {
  const realtime = (await server.ssrLoadModule(
    resolve(server.config.root, "../../packages/realtime/src/index.ts"),
  )) as RealtimeModule;
  const readData = (file: string) => readFile(join(server.config.publicDir, "data", file), "utf8");
  const loadPlatforms = async () =>
    realtime.parseStopPlatforms(await readData(STOP_PLATFORMS_FILE));
  const stopRealtime = realtime.createStopRealtimeHandler({
    reader: realtime.createRealtimeReader(),
    loadPlatforms,
    now: Date.now,
  });
  const lineVehicles = realtime.createLineVehiclesHandler({
    reader: realtime.createVehicleReader(),
    loadLineRoutes: async () => realtime.parseLineRoutes(await readData(LINE_ROUTES_FILE)),
    loadPlatforms,
    now: Date.now,
  });
  // Les handlers répondent 404 hors de leur route : l'aiguillage n'a pas à être exact.
  return (request) =>
    new URL(request.url).pathname.startsWith("/api/lines/")
      ? lineVehicles(request)
      : stopRealtime(request);
}

/**
 * Sert `/api/stops/{id}/realtime` et `/api/lines/{id}/vehicles` en développement avec la
 * logique des fonctions Vercel, qui lisent les vrais flux. Absent du build : `vite preview`
 * n'a pas d'API, la page reste en horaires théoriques.
 */
function realtimeDevApi(): Plugin {
  return {
    name: "rouen-bus:realtime-dev-api",
    apply: "serve",
    configureServer(server) {
      let handler: Promise<RealtimeHandler> | null = null;
      server.middlewares.use("/api", (req, res, next) => {
        handler ??= createDevRealtimeHandler(server).catch((error: unknown) => {
          // La requête suivante retente le chargement, après correction du code par exemple.
          handler = null;
          throw error;
        });
        handler
          .then((handle) =>
            handle(new Request(new URL(`/api${req.url ?? ""}`, "http://localhost"))),
          )
          .then(async (response) => {
            res.statusCode = response.status;
            response.headers.forEach((value, name) => {
              res.setHeader(name, value);
            });
            res.end(await response.text());
          })
          .catch(next);
      });
    },
  };
}

function absoluteOgImagePlugin(): Plugin {
  let warn: (message: string) => void = console.warn;
  return {
    name: "rouen-bus:absolute-og-image",
    apply: "build",
    configResolved(config) {
      warn = (message) => config.logger.warn(message);
    },
    transformIndexHtml(html) {
      const result = absoluteOgImage(html, process.env);
      if (result.warning !== null) warn(`[rouen-bus] ${result.warning}`);
      return result.html;
    },
  };
}

export default defineConfig({
  plugins: [react(), realtimeDevApi(), absoluteOgImagePlugin(), serviceWorkerPlugin()],
  define: {
    // Écrit par `pnpm data:build`, qui précède le build du front dans `pnpm build:prod`.
    __DATA_META__: JSON.stringify(
      readDataMeta(fileURLToPath(new URL("public/data/meta.json", import.meta.url))),
    ),
    // Garde du rechargement sur module introuvable (src/sw/missingModule.ts).
    __BUILD_ID__: JSON.stringify(new Date().toISOString()),
  },
  // Lu par scripts/check-initial-js.ts et pour le précache du service worker. Publié avec le
  // site, sans conséquence : noms de fichiers.
  // Vite avertit à chaque build pour le chunk de MapLibre (1,1 Mo minifié), chargé à l'ouverture
  // de l'onglet Carte : le seuil reste au défaut pour signaler tout autre chunk qui grossirait.
  // Isoler MapLibre par `codeSplitting` ajoute 1,5 Ko gzip au JS initial de chaque page.
  build: { manifest: true },
  test: {
    // Vitest ne traite aucun CSS par défaut : sans cette option, `tokens.css?raw` arrive vide
    // dans tokens.test.ts (vérifié avec Vitest 5.1).
    css: { include: [/tokens\.css/] },
  },
});
