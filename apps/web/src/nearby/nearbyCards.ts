import type { LoadFailure } from "../components/loadFailure.ts";
import type { RealtimeDisplayStatus } from "../stop/realtimeDisplay.ts";
import type { StopAreaState } from "../stop/stopAreaFeeds.ts";
import type { TimedDeparture } from "../stop/stopBoard.ts";
import type { NearbyStopArea } from "./nearbyStopAreas.ts";
import type { NearbyView } from "./nearbyView.ts";

/** Passages affichés par arrêt à proximité, toutes lignes confondues. */
export const NEARBY_DEPARTURES = 4;

/** « unavailable » : la zone est dans l'index, mais sans fichier de départs. */
export type NearbyCard = NearbyStopArea &
  (
    | { status: "loading" }
    | { status: "error"; failure: LoadFailure }
    | { status: "unavailable" }
    | {
        status: "ready";
        departures: readonly TimedDeparture[];
        realtime: RealtimeDisplayStatus;
      }
  );

/** Zones dont l'écran suit les départs : celles de la liste affichée, aucune avant. */
export function nearbyStopAreaIds(view: NearbyView): string[] {
  if (view.kind !== "results" || view.nearby.kind === "outside") return [];
  return view.nearby.stopAreas.map(({ stopArea }) => stopArea.id);
}

/** Une carte par arrêt à proximité, dans l'ordre des distances. */
export function nearbyCards(
  stopAreas: readonly NearbyStopArea[],
  states: ReadonlyMap<string, StopAreaState>,
): NearbyCard[] {
  return stopAreas.map((nearby): NearbyCard => {
    const state = states.get(nearby.stopArea.id) ?? { status: "loading" };
    switch (state.status) {
      case "notFound":
        return { ...nearby, status: "unavailable" };
      case "ready":
        return {
          ...nearby,
          status: "ready",
          departures: state.board.byTime.slice(0, NEARBY_DEPARTURES),
          realtime: state.realtime,
        };
      default:
        return { ...nearby, ...state };
    }
  });
}
