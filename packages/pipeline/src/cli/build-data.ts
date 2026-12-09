import { buildData } from "../build-data.ts";
import { sizeReport } from "../data-files.ts";
import { DATA_DIR } from "../paths.ts";

const start = performance.now();
const written = await buildData();
const seconds = ((performance.now() - start) / 1000).toFixed(1);

for (const line of sizeReport(written)) console.log(line);
console.log(`${written.length} fichier(s) écrit(s) dans ${DATA_DIR} en ${seconds} s`);
