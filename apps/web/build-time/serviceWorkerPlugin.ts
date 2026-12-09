import { readdir, readFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { build, type Plugin, type ResolvedConfig } from "vite";
import type { ViteManifest } from "../scripts/initialJs.ts";
import { precacheUrls, shellConfig } from "./precache.ts";

async function listPublicFiles(publicDir: string): Promise<string[]> {
  if (!publicDir) return [];
  const entries = await readdir(publicDir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(publicDir, join(entry.parentPath, entry.name)).split(sep).join("/"));
}

/**
 * Après le build de l'app, compile `src/sw/sw.ts` en `/sw.js` (nom fixe, sans hash : le
 * navigateur le recherche à cette adresse) avec la liste du précache lue dans le manifeste Vite.
 * Absent de `pnpm dev` : pas de service worker en développement.
 */
export function serviceWorkerPlugin(): Plugin {
  let config: ResolvedConfig;
  let buildFailed = false;
  return {
    name: "rouen-bus:service-worker",
    apply: "build",
    configResolved(resolved) {
      config = resolved;
    },
    buildEnd(error) {
      buildFailed = error !== undefined;
    },
    async closeBundle() {
      // Sans ce garde, le manifeste absent masquerait l'erreur du build.
      if (buildFailed) return;
      const outDir = resolve(config.root, config.build.outDir);
      const manifest = JSON.parse(
        await readFile(join(outDir, ".vite", "manifest.json"), "utf8"),
      ) as ViteManifest;
      const urls = precacheUrls(manifest, await listPublicFiles(config.publicDir));
      const files = new Map(
        await Promise.all(
          urls.map(async (url) => [url, await readFile(join(outDir, url))] as const),
        ),
      );
      await build({
        configFile: false,
        root: config.root,
        logLevel: "warn",
        publicDir: false,
        define: { __SW_SHELL__: JSON.stringify(shellConfig(files)) },
        build: {
          outDir,
          emptyOutDir: false,
          copyPublicDir: false,
          rolldownOptions: {
            input: resolve(config.root, "src/sw/sw.ts"),
            // Script classique : les service workers en module ne sont pas pris en charge partout.
            output: { format: "iife", entryFileNames: "sw.js" },
          },
        },
      });
    },
  };
}
