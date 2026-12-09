import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { LoadFailure } from "../components/loadFailure.ts";
import { StopSkeleton } from "../components/Skeleton.tsx";
import { ErrorState } from "../components/States.tsx";
import { FavouriteToggle } from "../favourites/FavouriteToggle.tsx";
import { type Favourite, favouritesStore, useFavourites } from "../favourites/favouritesStore.ts";
import { StorageNotice } from "../favourites/StorageNotice.tsx";
import { documentTitle } from "../layout/documentTitle.ts";
import { useDocumentTitle } from "../layout/useDocumentTitle.ts";
import type { MapFocus } from "../map/mapFocus.ts";
import { StopMapPanel } from "../map/StopMapPanel.tsx";
import { connectivity } from "../offline/connectivity.ts";
import { type SearchIndexState, searchIndexLoader } from "../search/searchIndexLoader.ts";
import {
  type DirectionKey,
  isShown,
  StopBoardView,
  toggleDirection,
} from "../stop/StopBoardView.tsx";
import { type StopAreaState, useStopAreaFeeds } from "../stop/stopAreaFeeds.ts";
import { browserStorage, readStopView, writeStopView } from "../stop/stopViewPreference.ts";
import { NotFoundPage } from "./NotFoundPage.tsx";
import { Page } from "./Page.tsx";

export type StopScreen =
  | { status: "loading" }
  | { status: "ready" }
  | { status: "notFound" }
  | { status: "error"; failure: LoadFailure };

/**
 * L'écran arrêt attend l'index (nom, commune) et les départs de la zone. Introuvable l'emporte
 * sur une erreur : le serveur de dev de Vite répond index.html, pas 404, à un fichier absent.
 */
export function stopScreen(
  index: SearchIndexState,
  data: StopAreaState,
  stopAreaId: string,
): StopScreen {
  const unknown =
    index.status === "ready" && !index.index.stopAreas.some((area) => area.id === stopAreaId);
  if (data.status === "notFound" || unknown) return { status: "notFound" };
  if (index.status === "error") return { status: "error", failure: index.failure };
  if (data.status === "error") return { status: "error", failure: data.failure };
  return index.status === "ready" && data.status === "ready"
    ? { status: "ready" }
    : { status: "loading" };
}

/** Seuls les favoris entrent dans la copie hors ligne (spec #33). */
const OFFLINE_HINT = "Ajoutez cet arrêt à vos favoris pour le consulter hors ligne.";

/**
 * Écran arrêt tant que ses données ne sont pas toutes là. `followed` : un favori, d'arrêt ou
 * par sens, cite la zone d'arrêt. `offline` : l'app est hors ligne (connectivity).
 */
export function StopScreenState({
  screen,
  onRetry,
  followed = false,
  offline = false,
}: {
  screen: Exclude<StopScreen, { status: "ready" }>;
  onRetry: () => void;
  followed?: boolean;
  offline?: boolean;
}) {
  switch (screen.status) {
    case "loading":
      return <StopSkeleton />;
    case "notFound":
      return <NotFoundPage kind="stop" />;
    case "error":
      return (
        <Page title="Arrêt">
          <ErrorState
            failure={screen.failure}
            onRetry={onRetry}
            hint={screen.failure === "network" && offline && !followed ? OFFLINE_HINT : undefined}
          />
        </Page>
      );
  }
}

export default function StopPage({ stopAreaId }: { stopAreaId: string }) {
  const indexState = useSyncExternalStore(
    searchIndexLoader.subscribe,
    searchIndexLoader.getState,
    searchIndexLoader.getState,
  );
  const [view, setView] = useState(() => readStopView(browserStorage()));
  const index = indexState.status === "ready" ? indexState.index : null;
  const { now, stopAreas, retry } = useStopAreaFeeds([stopAreaId], index?.lines ?? null, {
    requireKnown: false,
  });
  const state = stopAreas.get(stopAreaId) ?? { status: "loading" };
  // Abonnement : les étoiles se redessinent à chaque ajout ou retrait.
  const favourites = useFavourites();
  const offline = useSyncExternalStore(
    connectivity.subscribe,
    connectivity.isOffline,
    connectivity.isOffline,
  );

  useEffect(() => searchIndexLoader.load(), []);

  const stopArea = index?.stopAreas.find((area) => area.id === stopAreaId);
  // Une seule carte ouverte : un seul contexte WebGL et un seul suivi des véhicules.
  const [openDirection, setOpenDirection] = useState<DirectionKey | null>(null);
  const board = state.status === "ready" ? state.board : null;
  // Sinon la carte d'un sens sorti de la liste se rouvrirait seule à son retour.
  useEffect(() => {
    if (openDirection && board && !isShown(board, openDirection)) setOpenDirection(null);
  }, [openDirection, board]);
  // Même objet d'un rafraîchissement à l'autre : la carte ne redessine pas la zone d'arrêt.
  const focusStopArea = useMemo<MapFocus["stopArea"] | null>(
    () =>
      stopArea
        ? { id: stopArea.id, name: stopArea.name, lon: stopArea.lon, lat: stopArea.lat }
        : null,
    [stopArea],
  );
  // Zone d'arrêt courante des véhicules suivis : la carte n'importe pas l'index de recherche.
  const stopAreaNames = useMemo<MapFocus["stopAreaNames"]>(
    () => new Map(index?.stopAreas.map((area) => [area.id, area.name])),
    [index],
  );
  const screen = stopScreen(indexState, state, stopAreaId);
  useDocumentTitle(
    screen.status === "ready" && stopArea
      ? documentTitle({ name: "stop", stopAreaId }, stopArea.name)
      : null,
  );
  if (screen.status !== "ready" || !stopArea || !focusStopArea || state.status !== "ready") {
    return (
      <StopScreenState
        screen={screen.status === "ready" ? { status: "loading" } : screen}
        followed={favourites.favourites.some((favourite) => favourite.stopAreaId === stopAreaId)}
        offline={offline}
        onRetry={() => {
          searchIndexLoader.load();
          retry();
        }}
      />
    );
  }

  const stopFavourite: Favourite = { kind: "stop", stopAreaId, stopName: stopArea.name };
  return (
    <Page
      title={stopArea.name}
      subtitle={stopArea.commune ?? undefined}
      action={
        <FavouriteToggle
          active={favouritesStore.has(stopFavourite)}
          label={stopArea.name}
          onToggle={() => favouritesStore.toggle(stopFavourite)}
        />
      }
    >
      <StorageNotice state={favourites} />
      <StopBoardView
        board={state.board}
        now={now}
        view={view}
        realtime={state.realtime}
        onViewChange={(next) => {
          setView(next);
          setOpenDirection(null);
          writeStopView(browserStorage(), next);
        }}
        rowAction={(line, row) => {
          const favourite: Favourite = {
            kind: "direction",
            stopAreaId,
            stopName: stopArea.name,
            lineId: line.id,
            lineName: line.shortName,
            direction: row.direction,
            label: row.label,
          };
          return (
            <FavouriteToggle
              active={favouritesStore.has(favourite)}
              label={`${line.shortName} vers ${row.label}`}
              onToggle={() => favouritesStore.toggle(favourite)}
            />
          );
        }}
        directionMap={{
          open: openDirection,
          onToggle: (key) => setOpenDirection((open) => toggleDirection(open, key)),
          render: (line, row, departures) => (
            <StopMapPanel
              lineId={line.id}
              direction={row.direction}
              label={`Carte de la ligne ${line.shortName}, vers ${row.label}`}
              focus={{ stopArea: focusStopArea, departures, stopAreaNames }}
            />
          ),
        }}
      />
    </Page>
  );
}
