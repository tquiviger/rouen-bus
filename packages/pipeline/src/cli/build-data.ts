import { buildData } from "../build-data.ts";
import { sizeReport } from "../data-files.ts";
import { feedReport, warningLines } from "../feed-checks.ts";
import { DATA_DIR } from "../paths.ts";

const start = performance.now();
const { summary, warnings, written } = await buildData();
const seconds = ((performance.now() - start) / 1000).toFixed(1);

for (const line of feedReport(summary)) console.log(line);
for (const line of warningLines(warnings, process.env.GITHUB_ACTIONS === "true"))
  console.warn(line);
for (const line of sizeReport(written)) console.log(line);
console.log(`${written.length} fichier(s) écrit(s) dans ${DATA_DIR} en ${seconds} s`);
