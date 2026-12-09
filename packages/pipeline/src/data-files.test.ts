import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sizeReport, writeDataFiles } from "./data-files.ts";

let dir: string;
let outDir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "data-"));
  outDir = join(dir, "data");
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("sizeReport", () => {
  it("détaille les fichiers à la racine et résume chaque sous-dossier par sa médiane et son maximum", () => {
    const report = sizeReport([
      { path: "search-index.json", bytes: 118_000, gzipBytes: 20_700, brotliBytes: 17_100 },
      { path: "stop-areas/a.json", bytes: 10_000, gzipBytes: 1_000, brotliBytes: null },
      { path: "stop-areas/b.json", bytes: 30_000, gzipBytes: 3_000, brotliBytes: null },
      { path: "stop-areas/c.json", bytes: 90_000, gzipBytes: 9_000, brotliBytes: null },
    ]);

    expect(report).toEqual([
      "search-index.json : 118.0 Ko brut, 20.7 Ko gzip, 17.1 Ko brotli",
      "stop-areas/ : 3 fichiers, 130.0 Ko brut ; gzip médian 3.0 Ko, max 9.0 Ko (c.json)",
    ]);
  });
});

describe("writeDataFiles", () => {
  it("écrit chaque fichier en JSON compact, sous-dossiers compris", async () => {
    await writeDataFiles(outDir, [
      { path: "search-index.json", content: { lines: [], stopAreas: [] } },
      { path: "stop-areas/tcar-st-tarts.json", content: [1, 2] },
    ]);

    expect(await readFile(join(outDir, "search-index.json"), "utf8")).toBe(
      '{"lines":[],"stopAreas":[]}',
    );
    expect(await readFile(join(outDir, "stop-areas/tcar-st-tarts.json"), "utf8")).toBe("[1,2]");
  });

  it("remplace le contenu du dossier : un fichier qui n'est plus généré disparaît", async () => {
    await mkdir(outDir);
    await writeFile(join(outDir, "zone-supprimee.json"), "{}");

    await writeDataFiles(outDir, [{ path: "search-index.json", content: {} }]);

    expect(await readdir(outDir)).toEqual(["search-index.json"]);
  });

  it("renvoie la taille brute et compressée de chaque fichier", async () => {
    const content = {
      stopAreas: Array.from({ length: 200 }, () => ({ name: "Théâtre des Arts" })),
    };

    const [written] = await writeDataFiles(outDir, [
      { path: "index.json", content, maxCompressedBytes: 100_000 },
    ]);

    const onDisk = (await stat(join(outDir, "index.json"))).size;
    expect(written).toEqual(expect.objectContaining({ path: "index.json", bytes: onDisk }));
    expect(written?.gzipBytes).toBeGreaterThan(0);
    expect(written?.gzipBytes).toBeLessThan(onDisk / 10);
    expect(written?.brotliBytes).toBeGreaterThan(0);
    expect(written?.brotliBytes).toBeLessThan(onDisk / 10);
  });

  it("refuse un fichier qui dépasse son budget compressé, sans toucher aux données en place", async () => {
    await mkdir(outDir);
    await writeFile(join(outDir, "search-index.json"), "ancien");
    const noise = Array.from({ length: 2000 }, (_, i) => (i * 7919) % 104729);

    await expect(
      writeDataFiles(outDir, [
        { path: "search-index.json", content: noise, maxCompressedBytes: 1000 },
      ]),
    ).rejects.toThrow("search-index.json");
    expect(await readFile(join(outDir, "search-index.json"), "utf8")).toBe("ancien");
  });

  it("laisse les données en place intactes si une écriture échoue en cours de route", async () => {
    await mkdir(outDir);
    await writeFile(join(outDir, "search-index.json"), "ancien");

    await expect(
      writeDataFiles(outDir, [
        { path: "lines.json", content: [] },
        // « lines.json » est un fichier : y créer un sous-dossier échoue après la première écriture.
        { path: "lines.json/tcar-91.json", content: [] },
      ]),
    ).rejects.toThrow();
    expect(await readdir(outDir)).toEqual(["search-index.json"]);
    expect(await readFile(join(outDir, "search-index.json"), "utf8")).toBe("ancien");
    expect(await readdir(dir)).toEqual(["data"]);
  });

  it.each([
    ["../hors.json", "hors du dossier"],
    ["/tmp/absolu.json", "hors du dossier"],
    ["", "hors du dossier"],
  ])("refuse le chemin « %s »", async (path, message) => {
    await expect(writeDataFiles(outDir, [{ path, content: {} }])).rejects.toThrow(message);
  });

  it("refuse deux fichiers au même chemin", async () => {
    await expect(
      writeDataFiles(outDir, [
        { path: "lines/tcar-91.json", content: 1 },
        { path: "lines/./tcar-91.json", content: 2 },
      ]),
    ).rejects.toThrow("tcar-91.json");
  });

  it("ne mesure le brotli que des fichiers qui ont un budget", async () => {
    const written = await writeDataFiles(outDir, [
      { path: "search-index.json", content: { a: 1 }, maxCompressedBytes: 1000 },
      { path: "stop-areas/tcar-st-tarts.json", content: { a: 1 } },
    ]);

    expect(written.map((file) => file.brotliBytes === null)).toEqual([false, true]);
    expect(written.every((file) => file.gzipBytes > 0)).toBe(true);
  });
});
