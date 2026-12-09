import { lineDetailsFile, stopDeparturesFile } from "@rouen-bus/core";
import { parseRoute } from "../src/router/routes.ts";

/**
 * Fichiers de données sans lesquels une URL mesurée par Lighthouse afficherait « introuvable »,
 * page presque vide au score trompeur.
 */
export function requiredDataFiles(urls: readonly string[]): { url: string; file: string }[] {
  return urls.flatMap((url) => {
    const route = parseRoute(new URL(url).pathname);
    switch (route.name) {
      case "stop":
        return [{ url, file: stopDeparturesFile(route.stopAreaId) }];
      case "line":
        return [{ url, file: lineDetailsFile(route.lineId) }];
      case "notFound":
        throw new Error(`URL Lighthouse sans écran : ${url}`);
      default:
        return [];
    }
  });
}
