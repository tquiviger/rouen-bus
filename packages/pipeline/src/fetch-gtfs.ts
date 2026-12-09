import { chmod, mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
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
 * L'extraction passe par un dossier voisin : en cas d'échec, outDir reste tel quel,
 * jamais à moitié écrit. Renvoie les noms des fichiers extraits, triés.
 */
export async function extractGtfs(zip: Uint8Array, outDir: string): Promise<string[]> {
  const entries = Object.entries(unzipSync(zip)).filter(([name]) => GTFS_FILE.test(name));
  if (entries.length === 0) {
    throw new Error("L'archive ne contient aucun fichier GTFS");
  }
  const targetDir = resolve(outDir);
  await mkdir(dirname(targetDir), { recursive: true });
  const staging = await mkdtemp(`${targetDir}.tmp-`);
  const previous = `${staging}-old`;
  let hadPrevious = false;
  try {
    // mkdtemp crée le dossier en 0700.
    await chmod(staging, 0o755);
    // En série : après un échec, aucune écriture en vol ne recrée le dossier supprimé.
    for (const [name, content] of entries) await writeFile(join(staging, name), content);
    hadPrevious = await rename(targetDir, previous).then(
      () => true,
      (error: unknown) => {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") return false;
        throw error;
      },
    );
    await rename(staging, targetDir);
  } catch (error) {
    if (hadPrevious) await rename(previous, targetDir);
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
  if (hadPrevious) await rm(previous, { recursive: true, force: true });
  return entries.map(([name]) => name).sort();
}
