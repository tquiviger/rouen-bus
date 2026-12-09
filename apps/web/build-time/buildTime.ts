import { readFileSync } from "node:fs";
import type { DataMeta } from "@rouen-bus/core";

/**
 * Métadonnées écrites par `pnpm data:build`, lues au build du front pour être inlinées :
 * la date des données s'affiche sans requête ni JavaScript chargé à part.
 * null quand les données n'ont pas été construites (`pnpm build` seul en CI).
 */
export function readDataMeta(file: string): DataMeta | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as DataMeta;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

const OG_IMAGE_TAG = '<meta property="og:image" content="/';

/**
 * Open Graph exige une URL d'image absolue. Vercel expose le domaine de production au build
 * (VERCEL_PROJECT_PRODUCTION_URL, sans protocole) ; ailleurs, le chemin relatif reste.
 */
export function absoluteOgImage(
  html: string,
  env: Readonly<Record<string, string | undefined>>,
): { html: string; warning: string | null } {
  const host = env.VERCEL_PROJECT_PRODUCTION_URL;
  if (!host) {
    const warning = env.VERCEL
      ? "VERCEL_PROJECT_PRODUCTION_URL absente : og:image reste relative. Activer l'exposition des variables d'environnement système dans les réglages du projet Vercel."
      : null;
    return { html, warning };
  }
  if (!html.includes(OG_IMAGE_TAG)) {
    return {
      html,
      warning: "Balise og:image introuvable dans index.html : URL laissée telle quelle.",
    };
  }
  return {
    html: html.replace(OG_IMAGE_TAG, `${OG_IMAGE_TAG.slice(0, -1)}https://${host}/`),
    warning: null,
  };
}
