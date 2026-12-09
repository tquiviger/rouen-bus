import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const gzipAsync = promisify(gzip);
const brotliAsync = promisify(brotliCompress);

/** Fichier de données à servir au front. */
export interface DataFile {
  /** Chemin relatif au dossier des données, par exemple « search-index.json ». */
  path: string;
  content: unknown;
  /** Taille maximale une fois compressé, en gzip comme en brotli. Dépassée, la génération échoue. */
  maxCompressedBytes?: number;
}

export interface WrittenFile {
  path: string;
  bytes: number;
  gzipBytes: number;
  /** Mesuré seulement pour les fichiers qui ont un budget : brotli au niveau maximal est lent. */
  brotliBytes: number | null;
}

interface SerializedFile {
  target: string;
  body: Buffer;
  written: WrittenFile;
}

const kb = (bytes: number) => `${(bytes / 1000).toFixed(1)} Ko`;

/**
 * Lignes de rapport des tailles : un fichier à la racine par ligne,
 * un sous-dossier (un fichier par zone d'arrêt, par ligne…) résumé en une ligne.
 */
export function sizeReport(written: readonly WrittenFile[]): string[] {
  const report: string[] = [];
  const folders = new Map<string, WrittenFile[]>();
  for (const file of written) {
    const slash = file.path.indexOf("/");
    if (slash === -1) {
      const brotli = file.brotliBytes === null ? "" : `, ${kb(file.brotliBytes)} brotli`;
      report.push(`${file.path} : ${kb(file.bytes)} brut, ${kb(file.gzipBytes)} gzip${brotli}`);
      continue;
    }
    const folder = file.path.slice(0, slash + 1);
    folders.set(folder, [...(folders.get(folder) ?? []), file]);
  }
  for (const [folder, files] of folders) {
    const sorted = [...files].sort((a, b) => a.gzipBytes - b.gzipBytes);
    const median = sorted[Math.floor((sorted.length - 1) / 2)] as WrittenFile;
    const max = sorted[sorted.length - 1] as WrittenFile;
    const total = files.reduce((sum, file) => sum + file.bytes, 0);
    report.push(
      `${folder} : ${files.length} fichiers, ${kb(total)} brut ; gzip médian ${kb(median.gzipBytes)}, max ${kb(max.gzipBytes)} (${max.path.slice(folder.length)})`,
    );
  }
  return report;
}

/** Chemin relatif à outDir, ou erreur s'il en sort. */
function checkedPath(outDir: string, path: string): string {
  const relativePath = relative(outDir, resolve(outDir, path));
  if (
    path === "" ||
    isAbsolute(path) ||
    relativePath === "" ||
    relativePath.startsWith(`..${sep}`)
  ) {
    throw new Error(`Chemin de fichier de données hors du dossier : « ${path} »`);
  }
  return relativePath;
}

async function serialize(file: DataFile, relativePath: string): Promise<SerializedFile> {
  const body = Buffer.from(JSON.stringify(file.content));
  // Asynchrone : la compression tourne sur le pool de threads de libuv, en parallèle.
  const gzipBytes = (await gzipAsync(body, { level: 9 })).byteLength;
  const budget = file.maxCompressedBytes;
  const brotliBytes =
    budget === undefined
      ? null
      : (
          await brotliAsync(body, {
            params: { [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY },
          })
        ).byteLength;
  const compressed = Math.max(gzipBytes, brotliBytes ?? 0);
  if (budget !== undefined && compressed > budget) {
    throw new Error(
      `${file.path} pèse ${compressed} octets compressé, au-delà de son budget de ${budget}`,
    );
  }
  return {
    target: relativePath,
    body,
    written: { path: file.path, bytes: body.byteLength, gzipBytes, brotliBytes },
  };
}

/**
 * Remplace le contenu de outDir par les fichiers donnés, en JSON compact.
 * Les fichiers sont écrits dans un dossier voisin, puis substitués à outDir d'un seul renommage :
 * en cas d'échec, les données en place restent intactes.
 */
export async function writeDataFiles(
  outDir: string,
  files: readonly DataFile[],
): Promise<WrittenFile[]> {
  const targetDir = resolve(outDir);
  const seen = new Set<string>();
  const paths = files.map((file) => {
    const relativePath = checkedPath(targetDir, file.path);
    if (seen.has(relativePath)) throw new Error(`Fichier de données en double : « ${file.path} »`);
    seen.add(relativePath);
    return relativePath;
  });
  const serialized = await Promise.all(files.map((file, i) => serialize(file, paths[i] ?? "")));

  await mkdir(dirname(targetDir), { recursive: true });
  const staging = await mkdtemp(`${targetDir}.tmp-`);
  const previous = `${staging}-old`;
  try {
    for (const { target, body } of serialized) {
      const path = resolve(staging, target);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, body);
    }
    const hadPrevious = await rename(targetDir, previous).then(
      () => true,
      (error: unknown) => {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") return false;
        throw error;
      },
    );
    await rename(staging, targetDir);
    if (hadPrevious) await rm(previous, { recursive: true, force: true });
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
  return serialized.map(({ written }) => written);
}
