// Avant Lighthouse : les URL de lighthouserc.json doivent viser une zone d'arrêt et une ligne
// présentes dans les données générées par `pnpm data:build`.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { requiredDataFiles } from "./lighthousePages.ts";

const web = join(import.meta.dirname, "..");
const config = JSON.parse(readFileSync(join(web, "lighthouserc.json"), "utf8")) as {
  ci: { collect: { url: string[] } };
};

const missing = requiredDataFiles(config.ci.collect.url).filter(
  ({ file }) => !existsSync(join(web, "public", "data", file)),
);
for (const { url, file } of missing) {
  console.error(
    `${url} : public/data/${file} absent. Lancer pnpm data:build, ou remplacer dans apps/web/lighthouserc.json l'identifiant disparu du GTFS.`,
  );
}
if (missing.length > 0) process.exitCode = 1;
