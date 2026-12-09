import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { absoluteOgImage, readDataMeta } from "./buildTime.ts";

describe("readDataMeta", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "data-meta-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("lit les métadonnées écrites par data:build", async () => {
    const meta = { generatedAt: "2026-12-08T04:12:00.000Z", validity: null };
    await writeFile(join(dir, "meta.json"), JSON.stringify(meta));

    expect(readDataMeta(join(dir, "meta.json"))).toEqual(meta);
  });

  it("renvoie null quand les données n'ont pas été construites", () => {
    expect(readDataMeta(join(dir, "meta.json"))).toBeNull();
  });
});

const HTML = '<meta property="og:image" content="/og-image.png" />';

describe("absoluteOgImage", () => {
  it("préfixe l'image du domaine de production de Vercel", () => {
    expect(
      absoluteOgImage(HTML, { VERCEL: "1", VERCEL_PROJECT_PRODUCTION_URL: "bus.example.fr" }),
    ).toEqual({
      html: '<meta property="og:image" content="https://bus.example.fr/og-image.png" />',
      warning: null,
    });
  });

  it("garde le chemin relatif sans avertir hors de Vercel", () => {
    expect(absoluteOgImage(HTML, {})).toEqual({ html: HTML, warning: null });
  });

  it("avertit sur Vercel quand le domaine de production n'est pas exposé", () => {
    const { html, warning } = absoluteOgImage(HTML, { VERCEL: "1" });

    expect(html).toBe(HTML);
    expect(warning).toContain("VERCEL_PROJECT_PRODUCTION_URL");
  });

  it("avertit quand index.html n'a plus la balise attendue", () => {
    const { warning } = absoluteOgImage("<head></head>", {
      VERCEL: "1",
      VERCEL_PROJECT_PRODUCTION_URL: "bus.example.fr",
    });

    expect(warning).toContain("og:image");
  });
});
