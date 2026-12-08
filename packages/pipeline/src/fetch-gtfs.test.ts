import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadGtfs, extractGtfs } from "./fetch-gtfs.ts";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "gtfs-"));
});

afterEach(async () => {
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
