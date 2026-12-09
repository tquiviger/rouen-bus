export type ModuleLoader<T> = { load: () => Promise<T> };

/**
 * Import dynamique fait au premier `load()` et gardé ensuite. Un échec n'est pas gardé : le
 * `load()` suivant retente l'import.
 */
export function createModuleLoader<T>(importer: () => Promise<T>): ModuleLoader<T> {
  let pending: Promise<T> | null = null;
  return {
    load() {
      pending ??= importer().catch((error: unknown) => {
        pending = null;
        throw error;
      });
      return pending;
    },
  };
}

/**
 * MapLibre 6 n'a que WebGL 2 : sans lui, inutile de télécharger la bibliothèque. Le contexte
 * d'essai est libéré aussitôt : au-delà d'une limite, Chrome sacrifie le plus ancien, celui de
 * la carte affichée.
 */
export function supportsWebgl2(
  createCanvas: () => HTMLCanvasElement = () => document.createElement("canvas"),
): boolean {
  try {
    const context = createCanvas().getContext("webgl2");
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}

/** Résultat du premier appel, gardé pour les suivants. */
export function once<T>(compute: () => T): () => T {
  let result: { value: T } | null = null;
  return () => {
    result ??= { value: compute() };
    return result.value;
  };
}

/** Test fait à la première ouverture de l'onglet Carte, puis gardé pour toute la session. */
export const hasWebgl2 = once(() => supportsWebgl2());
