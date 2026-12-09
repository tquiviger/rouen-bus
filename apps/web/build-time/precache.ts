import { createHash } from "node:crypto";
import type { ViteManifest } from "../scripts/initialJs.ts";
import { SHELL_CACHE_PREFIX, SHELL_PAGE, type ShellConfig } from "../src/sw/shell.ts";

// `/data` a sa propre stratégie (réseau d'abord) ; l'image Open Graph ne sert qu'aux aperçus.
// Un fichier caché (.DS_Store) n'est pas servi : il ferait échouer toute l'installation.
const EXCLUDED_PUBLIC = [/^data\//, /^og-image\.png$/, /(^|\/)\./];

/**
 * Fichiers du build trop lourds pour être téléchargés par chaque visiteur à l'installation :
 * MapLibre et son worker (environ 800 Ko, onglet Carte de #77). Testé sur le chemin du fichier.
 * MapLibre est regroupé dans le chunk `LineMap` (#77) : on exclut aussi ce chunk et son CSS.
 * Ils restent chargés à la demande en ligne ; hors ligne, la carte ne s'ouvre pas.
 */
const EXCLUDED_BUILT = [/maplibre/i, /(^|\/)LineMap-/];

/**
 * Chemins du shell à précacher : `index.html`, tout ce que le build écrit dans `/assets`
 * (pages chargées à la demande et polices comprises) et les fichiers de `public/` hors exclusions.
 * `publicFiles` est relatif à `public/`, séparateur `/`.
 */
export function precacheUrls(manifest: ViteManifest, publicFiles: readonly string[]): string[] {
  const built = new Set<string>();
  for (const chunk of Object.values(manifest)) {
    for (const file of [chunk.file, ...(chunk.css ?? []), ...(chunk.assets ?? [])]) {
      if (!EXCLUDED_BUILT.some((pattern) => pattern.test(file))) built.add(`/${file}`);
    }
  }
  const fromPublic = publicFiles
    .filter((file) => !EXCLUDED_PUBLIC.some((pattern) => pattern.test(file)))
    .map((file) => `/${file}`);
  return [SHELL_PAGE, ...[...built].sort(), ...fromPublic.sort()];
}

/**
 * Le nom du cache change dès qu'un fichier du shell change : le service worker diffère alors
 * d'un octet au moins, et le navigateur installe la nouvelle version.
 */
export function shellConfig(files: ReadonlyMap<string, Uint8Array | string>): ShellConfig {
  const hash = createHash("sha256");
  for (const [url, content] of files) {
    hash
      .update(url)
      .update("\0")
      .update(createHash("sha256").update(content).digest())
      .update("\0");
  }
  return {
    cacheName: `${SHELL_CACHE_PREFIX}${hash.digest("hex").slice(0, 16)}`,
    urls: [...files.keys()],
  };
}
