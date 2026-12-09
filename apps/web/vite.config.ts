import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import react from "@vitejs/plugin-react";
import type { Plugin, ViteDevServer } from "vite";
import { defineConfig } from "vitest/config";

type RealtimeHandler = (request: Request) => Promise<Response>;

/** Ce que le plugin utilise de packages/realtime, chargé à la première requête. */
type RealtimeModule = {
  createRealtimeReader(): unknown;
  createStopRealtimeHandler(options: {
    reader: unknown;
    loadPlatforms: () => Promise<ReadonlyMap<string, readonly string[]>>;
    now: () => number;
  }): RealtimeHandler;
};

async function createDevRealtimeHandler(server: ViteDevServer): Promise<RealtimeHandler> {
  const realtime = (await server.ssrLoadModule(
    resolve(server.config.root, "../../packages/realtime/src/index.ts"),
  )) as RealtimeModule;
  const platformsFile = join(server.config.publicDir, "data", "stop-platforms.json");
  return realtime.createStopRealtimeHandler({
    reader: realtime.createRealtimeReader(),
    loadPlatforms: async () =>
      new Map(Object.entries(JSON.parse(await readFile(platformsFile, "utf8")))),
    now: Date.now,
  });
}

/**
 * Sert `/api/stops/{id}/realtime` en développement avec la logique de la fonction Vercel, qui
 * lit les vrais flux. Absent du build : `vite preview` n'a pas d'API, la page reste en
 * horaires théoriques.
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

export default defineConfig({
  plugins: [react(), realtimeDevApi()],
  // Lu par scripts/check-initial-js.ts. Publié avec le site, sans conséquence : noms de fichiers.
  build: { manifest: true },
  test: {
    // Vitest ne traite aucun CSS par défaut : sans cette option, `tokens.css?raw` arrive vide
    // dans tokens.test.ts (vérifié avec Vitest 5.1).
    css: { include: [/tokens\.css/] },
  },
});
