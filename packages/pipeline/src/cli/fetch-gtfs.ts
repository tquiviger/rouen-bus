import { downloadGtfs, extractGtfs } from "../fetch-gtfs.ts";
import { GTFS_DIR, GTFS_FEED_URL } from "../paths.ts";

const zip = await downloadGtfs(GTFS_FEED_URL);
const files = await extractGtfs(zip, GTFS_DIR);
const sizeMb = (zip.byteLength / 1_000_000).toFixed(1);

console.log(`GTFS téléchargé (${sizeMb} Mo) dans ${GTFS_DIR}`);
console.log(`Fichiers : ${files.join(", ")}`);
