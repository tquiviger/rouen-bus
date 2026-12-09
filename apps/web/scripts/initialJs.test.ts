import { describe, expect, it } from "vitest";
import { initialJsFiles, uncoveredLazyModules, type ViteManifest } from "./initialJs.ts";

// Forme d'un manifeste Vite réel, réduite : une entrée, une page chargée à la demande qui
// partage un module avec une autre, une feuille de style et un fichier HTML secondaire.
const manifest: ViteManifest = {
  "index.html": {
    file: "assets/index-A.js",
    isEntry: true,
    imports: ["_react-B.js"],
    dynamicImports: ["src/pages/StopPage.tsx", "src/pages/LinePage.tsx"],
    css: ["assets/index-A.css"],
  },
  "_react-B.js": { file: "assets/react-B.js" },
  "src/pages/StopPage.tsx": {
    file: "assets/StopPage-C.js",
    isDynamicEntry: true,
    imports: ["index.html", "_stopData-D.js"],
  },
  "src/pages/LinePage.tsx": {
    file: "assets/LinePage-E.js",
    isDynamicEntry: true,
    imports: ["index.html", "_stopData-D.js"],
  },
  "_stopData-D.js": { file: "assets/stopData-D.js", imports: ["index.html"] },
  "design.html": { file: "assets/design-F.js", isEntry: true, imports: ["_react-B.js"] },
};

describe("initialJsFiles", () => {
  it("suit les imports statiques de l'entrée, sans les pages chargées à la demande", () => {
    expect(initialJsFiles(manifest, "index.html", [])).toEqual([
      "assets/index-A.js",
      "assets/react-B.js",
    ]);
  });

  it("ajoute une page à la demande et ses imports statiques, sans doublon", () => {
    expect(initialJsFiles(manifest, "index.html", ["src/pages/StopPage.tsx"])).toEqual([
      "assets/index-A.js",
      "assets/react-B.js",
      "assets/StopPage-C.js",
      "assets/stopData-D.js",
    ]);
  });

  it("ignore les autres entrées HTML", () => {
    expect(initialJsFiles(manifest, "index.html", [])).not.toContain("assets/design-F.js");
  });

  it("échoue sur un module absent du manifeste, par exemple une page renommée", () => {
    expect(() => initialJsFiles(manifest, "index.html", ["src/pages/Absente.tsx"])).toThrow(
      "src/pages/Absente.tsx",
    );
  });
});

describe("uncoveredLazyModules", () => {
  it("liste les modules chargés à la demande qu'aucune page ne compte", () => {
    expect(uncoveredLazyModules(manifest, [["src/pages/StopPage.tsx"]])).toEqual([
      "src/pages/LinePage.tsx",
    ]);
  });

  it("est vide quand chaque module à la demande appartient à une page", () => {
    expect(
      uncoveredLazyModules(manifest, [["src/pages/StopPage.tsx"], ["src/pages/LinePage.tsx"]]),
    ).toEqual([]);
  });
});
