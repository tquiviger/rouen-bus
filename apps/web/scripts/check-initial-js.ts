// Budget de JS initial (#27), à lancer après `pnpm build` : échoue si une page dépasse le seuil.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import {
  initialJsFiles,
  onDemandModulesIn,
  uncoveredLazyModules,
  type ViteManifest,
} from "./initialJs.ts";

/** Ko de 1 000 octets, l'unité qu'affiche `vite build`. */
const BUDGET_BYTES = 150_000;

// Clés du manifeste : chemins des modules chargés par `lazy`. Chacun doit figurer dans une
// page, sinon le script échoue. L'accueil compte la section des favoris, même si Lighthouse la voit sans favori.
const PAGES: Readonly<Record<string, readonly string[]>> = {
  Accueil: ["src/favourites/FavouritesSection.tsx"],
  "Page arrêt": ["src/pages/StopPage.tsx"],
  "Page ligne": ["src/pages/LinePage.tsx"],
  "Arrêts à proximité": ["src/pages/NearbyPage.tsx"],
};

// Modules chargés après une action de l'usager, hors de tout JS initial : MapLibre à l'ouverture
// de l'onglet Carte (#77) ou de la carte d'un sens de la page arrêt (#129). Le script échoue si
// une page les charge à son ouverture.
const ON_DEMAND: readonly string[] = ["src/map/LineMap.tsx"];

// Chunks des pages que ces modules réutilisent, par nom (sans empreinte) : le suivi du temps réel
// de la page arrêt et des favoris sert aussi aux véhicules de la carte (#81). Jamais une
// bibliothèque propre à la carte.
const SHARED_WITH_PAGES: readonly string[] = ["livePolling"];

// Modules chargés après l'événement `load` sur toutes les pages : hors du JS initial.
const AFTER_LOAD: readonly string[] = ["src/offline/offlineCopySync.ts"];

const dist = join(import.meta.dirname, "..", "dist");
const manifest = JSON.parse(
  readFileSync(join(dist, ".vite", "manifest.json"), "utf8"),
) as ViteManifest;

const uncovered = uncoveredLazyModules(manifest, [...Object.values(PAGES), ON_DEMAND, AFTER_LOAD]);
if (uncovered.length > 0) {
  console.error(
    `Modules chargés à la demande absents de PAGES, ON_DEMAND et AFTER_LOAD : ${uncovered.join(", ")}`,
  );
  process.exit(1);
}

let overBudget = false;
for (const [page, lazyModules] of Object.entries(PAGES)) {
  const files = initialJsFiles(manifest, "index.html", lazyModules);
  const bytes = files.reduce(
    (sum, file) => sum + gzipSync(readFileSync(join(dist, file))).length,
    0,
  );
  const leaked = onDemandModulesIn(manifest, files, ON_DEMAND, SHARED_WITH_PAGES);
  const ok = bytes <= BUDGET_BYTES && leaked.length === 0;
  overBudget ||= !ok;
  console.log(
    `${ok ? "OK " : "KO "} ${page} : ${(bytes / 1000).toFixed(1)} Ko gzip sur ${BUDGET_BYTES / 1000} Ko (${files.length} fichiers)`,
  );
  if (leaked.length > 0) console.error(`    charge à l'ouverture : ${leaked.join(", ")}`);
}

if (overBudget) {
  console.error("JS initial au-delà du budget de performance (#27).");
  process.exitCode = 1;
}
