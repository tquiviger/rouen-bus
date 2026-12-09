import { describe, expect, it } from "vitest";
import type { ViteManifest } from "../scripts/initialJs.ts";
import { precacheUrls, shellConfig } from "./precache.ts";

// Extrait du manifeste écrit par `vite build`.
const MANIFEST: ViteManifest = {
  "node_modules/inter-tight-latin.woff2": { file: "assets/inter-tight-latin-DX.woff2" },
  "_Tabs-DR.js": {
    file: "assets/Tabs-DR.js",
    imports: ["index.html"],
    css: ["assets/Tabs-DY.css"],
  },
  "_Tabs-DY.css": { file: "assets/Tabs-DY.css" },
  "index.html": {
    file: "assets/index-g4.js",
    isEntry: true,
    dynamicImports: ["src/pages/LinePage.tsx"],
    css: ["assets/index-w6.css"],
    assets: ["assets/inter-tight-latin-DX.woff2"],
  },
  "src/pages/LinePage.tsx": {
    file: "assets/LinePage-q0.js",
    isDynamicEntry: true,
    imports: ["index.html", "_Tabs-DR.js"],
    dynamicImports: ["src/line/LineMap.tsx"],
  },
  "src/line/LineMap.tsx": {
    file: "assets/LineMap-a1.js",
    isDynamicEntry: true,
    imports: ["_maplibre-gl-Zx.js"],
    css: ["assets/LineMap-b2.css"],
    assets: ["assets/maplibre-gl-csp-worker-Qw.js"],
  },
  "_maplibre-gl-Zx.js": { file: "assets/maplibre-gl-Zx.js", css: ["assets/maplibre-gl-Yc.css"] },
};

describe("precacheUrls", () => {
  const urls = precacheUrls(MANIFEST, [
    "manifest.webmanifest",
    "favicon.svg",
    "icon-192.png",
    "og-image.png",
    "data/meta.json",
    "data/departures/tcar-st-tarts.json",
    ".DS_Store",
    "icons/.DS_Store",
  ]);

  it("précache index.html, chaque fichier du build et les fichiers publics, une fois chacun", () => {
    expect(urls).toEqual([
      "/index.html",
      "/assets/LinePage-q0.js",
      "/assets/Tabs-DR.js",
      "/assets/Tabs-DY.css",
      "/assets/index-g4.js",
      "/assets/index-w6.css",
      "/assets/inter-tight-latin-DX.woff2",
      "/favicon.svg",
      "/icon-192.png",
      "/manifest.webmanifest",
    ]);
  });

  it("exclut MapLibre, son worker et le module de carte qui l'embarque, trop lourds pour chaque visiteur", () => {
    expect(urls.some((url) => /maplibre/i.test(url))).toBe(false);
    expect(urls.some((url) => url.includes("/LineMap-"))).toBe(false);
  });

  it("exclut les fichiers cachés, qui feraient échouer l'installation", () => {
    expect(urls.some((url) => url.includes("/."))).toBe(false);
  });

  it("exclut /data et l'image Open Graph", () => {
    expect(urls.some((url) => url.startsWith("/data/"))).toBe(false);
    expect(urls).not.toContain("/og-image.png");
  });
});

describe("shellConfig", () => {
  const files = new Map<string, string>([
    ["/index.html", "<html>v1</html>"],
    ["/assets/index-g4.js", "console.log(1)"],
  ]);

  it("garde l'ordre des chemins", () => {
    expect(shellConfig(files).urls).toEqual(["/index.html", "/assets/index-g4.js"]);
  });

  it("nomme le cache d'après le contenu des fichiers", () => {
    const { cacheName } = shellConfig(files);
    expect(cacheName).toMatch(/^rouen-bus-shell-[0-9a-f]{16}$/);
    expect(shellConfig(new Map(files)).cacheName).toBe(cacheName);
    const changed = new Map(files).set("/index.html", "<html>v2</html>");
    expect(shellConfig(changed).cacheName).not.toBe(cacheName);
  });
});
