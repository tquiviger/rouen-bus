import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { unzipSync } from "fflate";

/** Seuls les fichiers GTFS à la racine de l'archive sont extraits, ce qui écarte tout chemin du type « ../ ». */
const GTFS_FILE = /^[a-z_]+\.txt$/;

const DOWNLOAD_TIMEOUT_MS = 60_000;

export async function downloadGtfs(url: string): Promise<Uint8Array> {
  const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) {
    throw new Error(`Téléchargement du GTFS impossible : HTTP ${response.status} sur ${url}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * Remplace le contenu de outDir par les fichiers GTFS de l'archive.
 * Renvoie les noms des fichiers extraits, triés.
 */
export async function extractGtfs(zip: Uint8Array, outDir: string): Promise<string[]> {
  const entries = Object.entries(unzipSync(zip)).filter(([name]) => GTFS_FILE.test(name));
  if (entries.length === 0) {
    throw new Error("L'archive ne contient aucun fichier GTFS");
  }
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  await Promise.all(entries.map(([name, content]) => writeFile(join(outDir, name), content)));
  return entries.map(([name]) => name).sort();
}
