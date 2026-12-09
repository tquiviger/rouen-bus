import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadGtfs, extractGtfs } from "./fetch-gtfs.ts";

/** Pannes simulées : écriture d'un fichier (disque plein), renommage du dossier extrait en place. */
const failures = vi.hoisted(() => ({
  writeName: null as string | null,
  renameFromStaging: false,
}));

vi.mock("node:fs/promises", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...fs,
    writeFile: (async (path, ...rest) => {
      if (failures.writeName !== null && String(path).endsWith(failures.writeName)) {
        throw new Error("ENOSPC simulé");
      }
      return fs.writeFile(path, ...rest);
    }) as typeof fs.writeFile,
    rename: (async (from, to) => {
      if (failures.renameFromStaging && /\.tmp-[A-Za-z0-9]+$/.test(String(from))) {
        throw new Error("EIO simulé");
      }
      return fs.rename(from, to);
    }) as typeof fs.rename,
  };
});

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "gtfs-"));
});

afterEach(async () => {
  failures.writeName = null;
  failures.renameFromStaging = false;
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true, force: true });
});

describe("extractGtfs", () => {
  it("remplace le dossier par les seuls fichiers GTFS de la racine de l'archive", async () => {
    const outDir = join(dir, "gtfs");
    await mkdir(outDir);
    await writeFile(join(outDir, "ancien.txt"), "à supprimer");
    const zip = zipSync({
      "stops.txt": strToU8("stop_id\n"),
      "routes.txt": strToU8("route_id\n"),
      "../evil.txt": strToU8("hors du dossier"),
      "docs/notes.txt": strToU8("sous-dossier"),
      LICENSE: strToU8("licence"),
    });

    const files = await extractGtfs(zip, outDir);

    expect(files).toEqual(["routes.txt", "stops.txt"]);
    expect((await readdir(outDir)).sort()).toEqual(["routes.txt", "stops.txt"]);
    expect(await readdir(dir)).toEqual(["gtfs"]);
  });

  it("laisse le cache précédent intact si l'extraction échoue en cours de route", async () => {
    const outDir = join(dir, "gtfs");
    await mkdir(outDir);
    await writeFile(join(outDir, "stops.txt"), "cache de la veille");
    const zip = zipSync({
      "stops.txt": strToU8("stop_id\n"),
      "trips.txt": strToU8("trip_id\n"),
    });
    failures.writeName = "trips.txt";

    await expect(extractGtfs(zip, outDir)).rejects.toThrow("ENOSPC");

    expect(await readdir(outDir)).toEqual(["stops.txt"]);
    expect(await readFile(join(outDir, "stops.txt"), "utf8")).toBe("cache de la veille");
    expect(await readdir(dir)).toEqual(["gtfs"]);
  });

  it("remet le cache précédent en place si la substitution du dossier échoue", async () => {
    const outDir = join(dir, "gtfs");
    await mkdir(outDir);
    await writeFile(join(outDir, "stops.txt"), "cache de la veille");
    failures.renameFromStaging = true;

    await expect(
      extractGtfs(zipSync({ "stops.txt": strToU8("stop_id\n") }), outDir),
    ).rejects.toThrow("EIO");

    expect(await readFile(join(outDir, "stops.txt"), "utf8")).toBe("cache de la veille");
    expect(await readdir(dir)).toEqual(["gtfs"]);
  });

  it("crée un dossier lisible par tous, comme mkdir", async () => {
    const outDir = join(dir, "gtfs");

    await extractGtfs(zipSync({ "stops.txt": strToU8("stop_id\n") }), outDir);

    expect((await stat(outDir)).mode & 0o777).toBe(0o755);
  });

  it("laisse le cache précédent intact si l'archive est tronquée", async () => {
    const outDir = join(dir, "gtfs");
    await mkdir(outDir);
    await writeFile(join(outDir, "stops.txt"), "cache de la veille");
    const zip = zipSync({ "stops.txt": strToU8("stop_id\n".repeat(1000)) });

    await expect(extractGtfs(zip.subarray(0, zip.byteLength / 2), outDir)).rejects.toThrow();

    expect(await readFile(join(outDir, "stops.txt"), "utf8")).toBe("cache de la veille");
  });

  it("refuse une archive sans fichier GTFS", async () => {
    const zip = zipSync({ "README.md": strToU8("rien") });

    await expect(extractGtfs(zip, join(dir, "gtfs"))).rejects.toThrow("aucun fichier GTFS");
  });
});

describe("downloadGtfs", () => {
  it("renvoie le contenu de l'archive", async () => {
    vi.stubGlobal("fetch", async () => new Response(new Uint8Array([1, 2, 3])));

    expect(await downloadGtfs("https://example.test/gtfs.zip")).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("échoue sur une réponse HTTP en erreur", async () => {
    vi.stubGlobal("fetch", async () => new Response("indisponible", { status: 503 }));

    await expect(downloadGtfs("https://example.test/gtfs.zip")).rejects.toThrow("HTTP 503");
  });
});
