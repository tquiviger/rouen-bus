import type { Line, SearchIndex, StopDepartures } from "@rouen-bus/core";
import type { LoadFailure } from "../components/loadFailure.ts";
import type { RealtimeDisplayStatus } from "../stop/realtimeDisplay.ts";
import type { DirectionRow, StopBoard, TimedDeparture } from "../stop/stopBoard.ts";
import {
  type DirectionFavourite,
  type Favourite,
  favouriteKey,
  type StopFavourite,
} from "./favouritesStore.ts";

/** Passages affichés pour un favori d'arrêt, toutes lignes confondues. */
export const HOME_STOP_DEPARTURES = 4;

/** Départs d'une zone d'arrêt visée par un favori. « notFound » : absente du flux en place. */
export type StopAreaState =
  | { status: "loading" }
  | { status: "notFound" }
  | { status: "error"; failure: LoadFailure }
  | {
      status: "ready";
      departures: StopDepartures;
      board: StopBoard;
      realtime: RealtimeDisplayStatus;
    };

type Pending =
  | { status: "loading" }
  | { status: "error"; failure: LoadFailure }
  | { status: "unavailable" };

export type DirectionCard = { key: string; favourite: DirectionFavourite } & (
  | Pending
  | {
      status: "ready";
      stopName: string;
      line: Line;
      label: string;
      /** null : le sens dessert toujours l'arrêt, sans passage dans l'horizon du tableau. */
      row: DirectionRow | null;
      realtime: RealtimeDisplayStatus;
    }
);

export type StopCard = { key: string; favourite: StopFavourite } & (
  | Pending
  | {
      status: "ready";
      stopName: string;
      commune: string | null;
      departures: readonly TimedDeparture[];
      realtime: RealtimeDisplayStatus;
    }
);

export type HomeFavourites = {
  directions: readonly DirectionCard[];
  stops: readonly StopCard[];
};

export type HomeFavouritesInput = {
  favourites: readonly Favourite[];
  index: SearchIndex | null;
  /** Cause de l'échec de l'index, null tant qu'il n'a pas échoué. */
  indexFailure: LoadFailure | null;
  stopAreas: ReadonlyMap<string, StopAreaState>;
};

/** Zones d'arrêt dont l'accueil charge les départs, une seule fois chacune. */
export function stopAreasToLoad(favourites: readonly Favourite[]): string[] {
  return [...new Set(favourites.map((favourite) => favourite.stopAreaId))];
}

type Resolved =
  | Pending
  | {
      status: "ready";
      stopArea: SearchIndex["stopAreas"][number];
      state: Extract<StopAreaState, { status: "ready" }>;
    };

/**
 * Un identifiant de zone d'arrêt n'est pas garanti stable d'un flux à l'autre : absent de l'index
 * ou des fichiers de départs, le favori est indisponible.
 */
function resolveStopArea(favourite: Favourite, input: HomeFavouritesInput): Resolved {
  if (input.indexFailure !== null) return { status: "error", failure: input.indexFailure };
  const state = input.stopAreas.get(favourite.stopAreaId) ?? { status: "loading" };
  if (state.status === "notFound") return { status: "unavailable" };
  if (input.index === null) return { status: "loading" };
  const stopArea = input.index.stopAreas.find((area) => area.id === favourite.stopAreaId);
  if (!stopArea) return { status: "unavailable" };
  if (state.status !== "ready") return state;
  return { status: "ready", stopArea, state };
}

function directionCard(favourite: DirectionFavourite, input: HomeFavouritesInput): DirectionCard {
  const base = { key: favouriteKey(favourite), favourite };
  const resolved = resolveStopArea(favourite, input);
  if (resolved.status !== "ready") return { ...base, ...resolved };
  const { stopArea, state } = resolved;
  const line = input.index?.lines.find((candidate) => candidate.id === favourite.lineId);
  const served = state.departures.groups.some(
    (group) => group.line === favourite.lineId && group.direction === favourite.direction,
  );
  if (!line || !served) return { ...base, status: "unavailable" };
  const row =
    state.board.lines
      .find((block) => block.line.id === favourite.lineId)
      ?.rows.find((candidate) => candidate.direction === favourite.direction) ?? null;
  return {
    ...base,
    status: "ready",
    stopName: stopArea.name,
    line,
    label: row?.label ?? favourite.label,
    row,
    realtime: state.realtime,
  };
}

function stopCard(favourite: StopFavourite, input: HomeFavouritesInput): StopCard {
  const base = { key: favouriteKey(favourite), favourite };
  const resolved = resolveStopArea(favourite, input);
  if (resolved.status !== "ready") return { ...base, ...resolved };
  const { stopArea, state } = resolved;
  return {
    ...base,
    status: "ready",
    stopName: stopArea.name,
    commune: stopArea.commune,
    departures: state.board.byTime.slice(0, HOME_STOP_DEPARTURES),
    realtime: state.realtime,
  };
}

/** Cartes de l'accueil : favoris par sens d'abord, puis favoris d'arrêt, dans l'ordre d'ajout. */
export function homeFavourites(input: HomeFavouritesInput): HomeFavourites {
  const directions: DirectionCard[] = [];
  const stops: StopCard[] = [];
  for (const favourite of input.favourites) {
    if (favourite.kind === "direction") directions.push(directionCard(favourite, input));
    else stops.push(stopCard(favourite, input));
  }
  return { directions, stops };
}
