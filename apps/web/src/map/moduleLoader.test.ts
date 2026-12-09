import { describe, expect, it, vi } from "vitest";
import { createModuleLoader, once, supportsWebgl2 } from "./moduleLoader.ts";

describe("createModuleLoader", () => {
  it("ne demande rien avant le premier chargement", () => {
    const importer = vi.fn(async () => "module");
    createModuleLoader(importer);
    expect(importer).not.toHaveBeenCalled();
  });

  it("garde le module chargé : rouvrir l'onglet ne le redemande pas", async () => {
    const importer = vi.fn(async () => "module");
    const loader = createModuleLoader(importer);
    await expect(loader.load()).resolves.toBe("module");
    await expect(loader.load()).resolves.toBe("module");
    expect(importer).toHaveBeenCalledTimes(1);
  });

  it("redemande le module après un échec, pour « Réessayer »", async () => {
    const importer = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch dynamically imported module"))
      .mockResolvedValueOnce("module");
    const loader = createModuleLoader(importer);
    await expect(loader.load()).rejects.toThrow(TypeError);
    await expect(loader.load()).resolves.toBe("module");
    expect(importer).toHaveBeenCalledTimes(2);
  });
});

describe("supportsWebgl2", () => {
  const canvasWith = (context: unknown) => () =>
    ({ getContext: (type: string) => (type === "webgl2" ? context : null) }) as HTMLCanvasElement;

  it("répond oui quand le navigateur crée un contexte WebGL 2, exigé par MapLibre", () => {
    expect(supportsWebgl2(canvasWith({ getExtension: () => null }))).toBe(true);
  });

  it("répond non sans contexte WebGL 2", () => {
    expect(supportsWebgl2(canvasWith(null))).toBe(false);
  });

  it("répond non hors navigateur", () => {
    expect(
      supportsWebgl2(() => {
        throw new ReferenceError("document is not defined");
      }),
    ).toBe(false);
  });

  it("libère le contexte d'essai : le navigateur limite le nombre de contextes vivants", () => {
    const loseContext = vi.fn();
    const context = {
      getExtension: (name: string) => (name === "WEBGL_lose_context" ? { loseContext } : null),
    };
    supportsWebgl2(canvasWith(context));
    expect(loseContext).toHaveBeenCalledOnce();
  });
});

describe("once", () => {
  it("ne fait le test qu'une fois, quel que soit le nombre d'ouvertures de l'onglet", () => {
    const probe = vi.fn(() => true);
    const check = once(probe);
    expect([check(), check(), check()]).toEqual([true, true, true]);
    expect(probe).toHaveBeenCalledOnce();
  });
});
