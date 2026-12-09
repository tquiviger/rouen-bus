/** Partie utilisée du manifeste que Vite écrit dans `dist/.vite/manifest.json`. */
export type ViteManifest = Readonly<
  Record<
    string,
    {
      file: string;
      isEntry?: boolean;
      isDynamicEntry?: boolean;
      imports?: readonly string[];
      dynamicImports?: readonly string[];
      css?: readonly string[];
    }
  >
>;

/**
 * Fichiers JS chargés pour afficher une page : l'entrée, les modules chargés à la demande par
 * la page (`lazy`), et tout ce qu'ils importent statiquement. Dans l'ordre de découverte.
 */
export function initialJsFiles(
  manifest: ViteManifest,
  entry: string,
  lazyModules: readonly string[],
): string[] {
  const seen = new Set<string>();
  const files: string[] = [];
  const visit = (key: string) => {
    if (seen.has(key)) return;
    const chunk = manifest[key];
    if (!chunk) throw new Error(`Module absent du manifeste Vite : ${key}`);
    seen.add(key);
    files.push(chunk.file);
    for (const imported of chunk.imports ?? []) visit(imported);
  };
  visit(entry);
  for (const key of lazyModules) visit(key);
  return files;
}

/**
 * Modules chargés à la demande (`lazy`) absents de toutes les pages : leur JS échapperait au
 * budget sans erreur.
 */
export function uncoveredLazyModules(
  manifest: ViteManifest,
  pages: readonly (readonly string[])[],
): string[] {
  const covered = new Set(pages.flat());
  return Object.entries(manifest)
    .filter(([key, chunk]) => chunk.isDynamicEntry && !covered.has(key))
    .map(([key]) => key);
}
