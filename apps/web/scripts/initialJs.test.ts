import { describe, expect, it } from "vitest";
import {
  initialJsFiles,
  onDemandModulesIn,
  uncoveredLazyModules,
  type ViteManifest,
} from "./initialJs.ts";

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

describe("onDemandModulesIn", () => {
  const withMap: ViteManifest = {
    ...manifest,
    "src/map/LineMap.tsx": { file: "assets/LineMap-G.js", isDynamicEntry: true },
  };

  it("ne signale rien quand le module à la demande reste hors du JS initial", () => {
    const files = initialJsFiles(withMap, "index.html", ["src/pages/LinePage.tsx"]);
    expect(onDemandModulesIn(withMap, files, ["src/map/LineMap.tsx"])).toEqual([]);
  });

  it("signale un module à la demande importé statiquement par une page", () => {
    const leaky: ViteManifest = {
      ...withMap,
      "src/pages/LinePage.tsx": {
        file: "assets/LinePage-E.js",
        isDynamicEntry: true,
        imports: ["index.html", "src/map/LineMap.tsx"],
      },
    };
    const files = initialJsFiles(leaky, "index.html", ["src/pages/LinePage.tsx"]);
    expect(onDemandModulesIn(leaky, files, ["src/map/LineMap.tsx"])).toEqual([
      "src/map/LineMap.tsx",
    ]);
  });

  it("signale une page qui importe la bibliothèque isolée dans le chunk du module à la demande", () => {
    const split: ViteManifest = {
      ...manifest,
      "src/map/LineMap.tsx": {
        file: "assets/LineMap-G.js",
        isDynamicEntry: true,
        imports: ["index.html", "_maplibre-H.js"],
      },
      "_maplibre-H.js": { file: "assets/maplibre-H.js" },
      "src/pages/LinePage.tsx": {
        file: "assets/LinePage-E.js",
        isDynamicEntry: true,
        imports: ["index.html", "_maplibre-H.js"],
      },
    };
    const files = initialJsFiles(split, "index.html", ["src/pages/LinePage.tsx"]);
    expect(onDemandModulesIn(split, files, ["src/map/LineMap.tsx"])).toEqual([
      "src/map/LineMap.tsx",
    ]);
  });

  it("ne compte pas les modules que le module à la demande partage avec l'entrée", () => {
    const shared: ViteManifest = {
      ...manifest,
      "src/map/LineMap.tsx": {
        file: "assets/LineMap-G.js",
        isDynamicEntry: true,
        imports: ["index.html", "_react-B.js"],
      },
    };
    const files = initialJsFiles(shared, "index.html", ["src/pages/LinePage.tsx"]);
    expect(onDemandModulesIn(shared, files, ["src/map/LineMap.tsx"])).toEqual([]);
  });

  // Le suivi des véhicules de la carte réutilise celui de la page arrêt (#81).
  const sharedPolling: ViteManifest = {
    ...manifest,
    "src/map/LineMap.tsx": {
      file: "assets/LineMap-G.js",
      isDynamicEntry: true,
      imports: ["index.html", "_stopData-D.js"],
    },
    "_stopData-D.js": { file: "assets/stopData-D.js", name: "stopData", imports: ["index.html"] },
  };

  it("signale un chunk que la carte partage avec une page, s'il n'est pas déclaré partagé", () => {
    const files = initialJsFiles(sharedPolling, "index.html", ["src/pages/StopPage.tsx"]);
    expect(onDemandModulesIn(sharedPolling, files, ["src/map/LineMap.tsx"])).toEqual([
      "src/map/LineMap.tsx",
    ]);
  });

  it("ne compte pas un chunk déclaré partagé avec les pages", () => {
    const files = initialJsFiles(sharedPolling, "index.html", ["src/pages/StopPage.tsx"]);
    expect(onDemandModulesIn(sharedPolling, files, ["src/map/LineMap.tsx"], ["stopData"])).toEqual(
      [],
    );
  });

  it("signale deux pages qui importent par erreur la même bibliothèque de la carte", () => {
    const leaky: ViteManifest = {
      ...manifest,
      "src/map/LineMap.tsx": {
        file: "assets/LineMap-G.js",
        isDynamicEntry: true,
        imports: ["index.html", "_maplibre-H.js"],
      },
      "_maplibre-H.js": { file: "assets/maplibre-H.js", name: "maplibre-gl" },
      "src/pages/StopPage.tsx": {
        file: "assets/StopPage-C.js",
        isDynamicEntry: true,
        imports: ["index.html", "_maplibre-H.js"],
      },
      "src/pages/LinePage.tsx": {
        file: "assets/LinePage-E.js",
        isDynamicEntry: true,
        imports: ["index.html", "_maplibre-H.js"],
      },
    };
    for (const page of ["src/pages/StopPage.tsx", "src/pages/LinePage.tsx"]) {
      const files = initialJsFiles(leaky, "index.html", [page]);
      expect(onDemandModulesIn(leaky, files, ["src/map/LineMap.tsx"], ["stopData"])).toEqual([
        "src/map/LineMap.tsx",
      ]);
    }
  });

  it("échoue sur un module à la demande absent du manifeste", () => {
    expect(() => onDemandModulesIn(manifest, [], ["src/map/LineMap.tsx"])).toThrow(
      "src/map/LineMap.tsx",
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
