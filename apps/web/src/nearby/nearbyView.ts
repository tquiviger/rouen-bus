import { FAILURE_MESSAGES, type LoadFailure } from "../components/loadFailure.ts";
import type { SearchIndexState } from "../search/searchIndexLoader.ts";
import type { LocatorState, UserPosition } from "./locator.ts";
import type { NearbyCard } from "./nearbyCards.ts";
import { findNearby, type Nearby } from "./nearbyStopAreas.ts";

/**
 * Actualisation d'une position déjà affichée : en cours, réussie, ou ratée. Ratée, la liste de la
 * dernière position reste à l'écran.
 */
export type NearbyRefresh = "locating" | "done" | "denied" | "failed";

/** Ce que montre l'écran des arrêts à proximité. */
export type NearbyView =
  | { kind: "waiting" }
  | { kind: "prompt" }
  | { kind: "locating" }
  | { kind: "denied" }
  | { kind: "failed" }
  | { kind: "indexLoading" }
  | { kind: "indexError"; failure: LoadFailure }
  | {
      kind: "results";
      position: UserPosition;
      nearby: Nearby;
      /** null : première position de la session. */
      refresh: NearbyRefresh | null;
    };

export function nearbyView(locator: LocatorState, index: SearchIndexState): NearbyView {
  switch (locator.status) {
    case "unchecked":
    case "checking":
      return { kind: "waiting" };
    case "idle":
      return { kind: "prompt" };
    case "located":
      return results(locator.position, index, locator.refreshed ? "done" : null);
    case "locating":
      return locator.position === null
        ? { kind: "locating" }
        : results(locator.position, index, "locating");
    case "denied":
      return locator.position === null
        ? { kind: "denied" }
        : results(locator.position, index, "denied");
    case "unavailable":
    case "timeout":
      return locator.position === null
        ? { kind: "failed" }
        : results(locator.position, index, "failed");
  }
}

function results(
  position: UserPosition,
  index: SearchIndexState,
  refresh: NearbyRefresh | null,
): NearbyView {
  if (index.status === "error") return { kind: "indexError", failure: index.failure };
  if (index.status !== "ready") return { kind: "indexLoading" };
  return { kind: "results", position, nearby: findNearby(index.index, position), refresh };
}

/**
 * Annonce de la zone live : les changements d'état, jamais le contenu de la liste. Les cartes
 * restent muettes, sauf quand toutes ont échoué.
 */
export function nearbyStatus(view: NearbyView, cards: readonly NearbyCard[] = []): string {
  const status = viewStatus(view);
  if (cards.length === 0 || cards.some((card) => card.status !== "error")) return status;
  const offline = cards.some((card) => card.status === "error" && card.failure === "network");
  return `${status} Les prochains passages n'ont pas pu être chargés. ${FAILURE_MESSAGES[offline ? "network" : "server"]}`;
}

function viewStatus(view: NearbyView): string {
  switch (view.kind) {
    case "locating":
      return "Recherche de votre position…";
    case "indexLoading":
      return "Recherche des arrêts…";
    case "denied":
      return "Géolocalisation refusée.";
    case "failed":
      return "Position introuvable.";
    case "results": {
      if (view.refresh === "locating") return "Recherche de votre position…";
      if (view.refresh === "denied") return "Géolocalisation refusée.";
      if (view.refresh === "failed") return "Position introuvable.";
      const found = foundMessage(view.nearby);
      // Même liste qu'avant : sans ce préfixe, rien ne dirait que l'actualisation a abouti.
      return view.refresh === "done" ? `Position actualisée. ${found}` : found;
    }
    // L'erreur d'index s'annonce par son propre role="alert".
    default:
      return "";
  }
}

function foundMessage(nearby: Nearby): string {
  if (nearby.kind === "outside") return "Vous semblez hors du réseau Astuce.";
  if (nearby.kind === "nearest") return "Aucun arrêt à moins de 1 km.";
  const count = nearby.stopAreas.length;
  return `${count} ${count === 1 ? "arrêt" : "arrêts"} à moins de 1 km.`;
}
