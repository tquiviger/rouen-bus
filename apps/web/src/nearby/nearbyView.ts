import { FAILURE_MESSAGES, type LoadFailure } from "../components/loadFailure.ts";
import type { SearchIndexState } from "../search/searchIndexLoader.ts";
import type { GeolocationSupport } from "./geolocationSupport.ts";
import type { LocatorState, PositionError, UserPosition } from "./locator.ts";
import type { NearbyCard } from "./nearbyCards.ts";
import {
  findNearby,
  formatDistance,
  NEARBY_RADIUS_METERS,
  type Nearby,
} from "./nearbyStopAreas.ts";

/**
 * Lecture de position ratée. `alert` : elle suivait un geste de l'usager, qui attend une réponse.
 * Sinon (lecture lancée à l'ouverture, réglage changé), l'annonce reste polie.
 */
export type LocationFailure = { error: PositionError; alert: boolean };

/**
 * Actualisation d'une position déjà affichée : en cours, réussie, ou ratée. Ratée, la liste de la
 * dernière position reste à l'écran.
 */
export type NearbyRefresh = "locating" | "done" | LocationFailure;

/** Ce que montre l'écran des arrêts à proximité. */
export type NearbyView =
  | { kind: "waiting" }
  | { kind: "prompt" }
  | { kind: "locating" }
  | { kind: "unsupported"; reason: Exclude<GeolocationSupport, "available"> }
  | ({ kind: "failed" } & LocationFailure)
  | { kind: "indexLoading" }
  | { kind: "indexError"; failure: LoadFailure }
  | {
      kind: "results";
      position: UserPosition;
      nearby: Nearby;
      /** null : première position de la session. */
      refresh: NearbyRefresh | null;
      /** Incertitude arrondie à la centaine de mètres supérieure, quand elle dépasse 200 m. */
      approximateTo: number | null;
    };

/** En deçà, l'ordre des arrêts reste fiable : rien à signaler. */
export const APPROXIMATE_ABOVE_METERS = 200;

export function nearbyView(
  locator: LocatorState,
  index: SearchIndexState,
  support: GeolocationSupport = "available",
): NearbyView {
  if (support !== "available") return { kind: "unsupported", reason: support };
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
    case "unavailable":
    case "timeout": {
      const failure = { error: locator.status, alert: locator.requested };
      return locator.position === null
        ? { kind: "failed", ...failure }
        : results(locator.position, index, failure);
    }
  }
}

function results(
  position: UserPosition,
  index: SearchIndexState,
  refresh: NearbyRefresh | null,
): NearbyView {
  if (index.status === "error") return { kind: "indexError", failure: index.failure };
  if (index.status !== "ready") return { kind: "indexLoading" };
  return {
    kind: "results",
    position,
    nearby: findNearby(index.index, position),
    refresh,
    approximateTo:
      position.accuracy > APPROXIMATE_ABOVE_METERS
        ? Math.ceil(position.accuracy / 100) * 100
        : null,
  };
}

/** Mention d'une position imprécise. Au-delà du rayon de 1 km, la liste elle-même est douteuse. */
export function approximationNotice(approximateTo: number): string {
  const margin = formatDistance(approximateTo);
  return approximateTo > NEARBY_RADIUS_METERS
    ? `Position très approximative, à ${margin} près. Les arrêts listés peuvent être loin de vous.`
    : `Position approximative, à ${margin} près.`;
}

const FAILURE_STATUS: Record<PositionError, string> = {
  denied: "Géolocalisation refusée.",
  unavailable: "Position introuvable.",
  timeout: "Délai de localisation dépassé.",
};

const UNSUPPORTED_STATUS: Record<Exclude<GeolocationSupport, "available">, string> = {
  insecure: "Géolocalisation impossible sur une connexion non sécurisée.",
  missing: "Géolocalisation indisponible dans ce navigateur.",
};

/** Échec à annoncer par une alerte : seulement celui qui suit un geste de l'usager. */
export function nearbyAlert(view: NearbyView): string {
  const failure = viewFailure(view);
  return failure?.alert === true ? FAILURE_STATUS[failure.error] : "";
}

function viewFailure(view: NearbyView): LocationFailure | null {
  if (view.kind === "failed") return view;
  if (view.kind === "results" && typeof view.refresh === "object") return view.refresh;
  return null;
}

/**
 * Annonce de la zone live polie : les changements d'état, jamais le contenu de la liste. Les cartes
 * restent muettes, sauf quand toutes ont échoué. L'échec annoncé par l'alerte n'y est pas répété.
 */
export function nearbyStatus(view: NearbyView, cards: readonly NearbyCard[] = []): string {
  const status = viewStatus(view);
  if (cards.length === 0 || cards.some((card) => card.status !== "error")) return status;
  const offline = cards.some((card) => card.status === "error" && card.failure === "network");
  const failed = `Les prochains passages n'ont pas pu être chargés. ${FAILURE_MESSAGES[offline ? "network" : "server"]}`;
  return status === "" ? failed : `${status} ${failed}`;
}

function viewStatus(view: NearbyView): string {
  const failure = viewFailure(view);
  const failed = failure === null || failure.alert ? "" : FAILURE_STATUS[failure.error];
  switch (view.kind) {
    case "failed":
      return failed;
    case "locating":
      return "Recherche de votre position…";
    case "indexLoading":
      return "Recherche des arrêts…";
    case "unsupported":
      return UNSUPPORTED_STATUS[view.reason];
    case "results": {
      if (view.refresh === "locating") return "Recherche de votre position…";
      return [
        failed,
        // Même liste qu'avant : sans ce préfixe, rien ne dirait que l'actualisation a abouti.
        view.refresh === "done" ? "Position actualisée." : "",
        foundMessage(view.nearby),
        view.approximateTo === null ? "" : approximationNotice(view.approximateTo),
      ]
        .filter((part) => part !== "")
        .join(" ");
    }
    // L'erreur d'index s'annonce par son propre role="alert".
    default:
      return "";
  }
}

export const OUTSIDE_MESSAGE = "Vous semblez hors du réseau Astuce : aucun arrêt à moins de 5 km.";

function foundMessage(nearby: Nearby): string {
  // Le titre « Hors du réseau » reçoit le focus, et le message le suit : rien à répéter ici.
  if (nearby.kind === "outside") return "";
  if (nearby.kind === "nearest") return "Aucun arrêt à moins de 1 km.";
  const count = nearby.stopAreas.length;
  return `${count} ${count === 1 ? "arrêt" : "arrêts"} à moins de 1 km.`;
}
