import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { type LoadFailure, loadFailure } from "../components/loadFailure.ts";
import { StopSkeleton } from "../components/Skeleton.tsx";
import { ErrorState } from "../components/States.tsx";
import { FavouriteToggle } from "../favourites/FavouriteToggle.tsx";
import { type Favourite, favouritesStore, useFavourites } from "../favourites/favouritesStore.ts";
import { StorageNotice } from "../favourites/StorageNotice.tsx";
import { documentTitle } from "../layout/documentTitle.ts";
import { useDocumentTitle } from "../layout/useDocumentTitle.ts";
import { type SearchIndexState, searchIndexLoader } from "../search/searchIndexLoader.ts";
import {
  createRealtimePoller,
  documentVisibility,
  fetchStopRealtime,
  startTicker,
} from "../stop/livePolling.ts";
import { displayedRealtime, type RealtimeSnapshot } from "../stop/realtimeDisplay.ts";
import { createPredictions } from "../stop/realtimeJoin.ts";
import { StopBoardView } from "../stop/StopBoardView.tsx";
import { createStopBoard } from "../stop/stopBoard.ts";
import { loadStopData, type StopData, StopNotFoundError } from "../stop/stopData.ts";
import { browserStorage, readStopView, writeStopView } from "../stop/stopViewPreference.ts";
import { NotFoundPage } from "./NotFoundPage.tsx";
import { Page } from "./Page.tsx";

/**
 * Les attentes se comptent en minutes entières : un rafraîchissement par demi-minute suffit. Le
 * temps réel est relu au même rythme, que la fonction et le CDN gardent 20 s en cache.
 */
const TICK_MS = 30_000;

const NO_REALTIME: RealtimeSnapshot = { response: null, receivedAtMs: null, settled: false };

export type DataState =
  | { status: "loading" }
  | { status: "ready"; data: StopData }
  | { status: "notFound" }
  | { status: "error"; failure: LoadFailure };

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
  data: DataState,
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

/** Écran arrêt tant que ses données ne sont pas toutes là. */
export function StopScreenState({
  screen,
  onRetry,
}: {
  screen: Exclude<StopScreen, { status: "ready" }>;
  onRetry: () => void;
}) {
  switch (screen.status) {
    case "loading":
      return <StopSkeleton />;
    case "notFound":
      return <NotFoundPage kind="stop" />;
    case "error":
      return (
        <Page title="Arrêt">
          <ErrorState failure={screen.failure} onRetry={onRetry} />
        </Page>
      );
  }
}

/**
 * Heure courante et dernier temps réel reçu, relus ensemble à chaque battement. Tout s'arrête
 * pendant que l'onglet est caché et reprend dès son retour.
 */
function useLiveStop(stopAreaId: string): { now: Date; snapshot: RealtimeSnapshot } {
  const [now, setNow] = useState(() => new Date());
  const [snapshot, setSnapshot] = useState(NO_REALTIME);
  useEffect(() => {
    setSnapshot(NO_REALTIME);
    const poller = createRealtimePoller(
      (signal) => fetchStopRealtime(stopAreaId, signal),
      setSnapshot,
    );
    const stopTicker = startTicker(TICK_MS, documentVisibility, () => {
      setNow(new Date());
      poller.refresh();
    });
    return () => {
      stopTicker();
      poller.stop();
    };
  }, [stopAreaId]);
  return { now, snapshot };
}

export default function StopPage({ stopAreaId }: { stopAreaId: string }) {
  const indexState = useSyncExternalStore(
    searchIndexLoader.subscribe,
    searchIndexLoader.getState,
    searchIndexLoader.getState,
  );
  const [dataState, setDataState] = useState<DataState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState(() => readStopView(browserStorage()));
  const { now, snapshot } = useLiveStop(stopAreaId);
  // Abonnement : les étoiles se redessinent à chaque ajout ou retrait.
  const favourites = useFavourites();

  useEffect(() => searchIndexLoader.load(), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt relance le chargement.
  useEffect(() => {
    let cancelled = false;
    setDataState({ status: "loading" });
    loadStopData(stopAreaId).then(
      (data) => !cancelled && setDataState({ status: "ready", data }),
      (error: unknown) =>
        !cancelled &&
        setDataState(
          error instanceof StopNotFoundError
            ? { status: "notFound" }
            : { status: "error", failure: loadFailure(error) },
        ),
    );
    return () => {
      cancelled = true;
    };
  }, [stopAreaId, attempt]);

  const index = indexState.status === "ready" ? indexState.index : null;
  const stopArea = index?.stopAreas.find((area) => area.id === stopAreaId);
  const boardAt = useMemo(
    () =>
      index && dataState.status === "ready"
        ? createStopBoard({ ...dataState.data, lines: index.lines })
        : null,
    [index, dataState],
  );
  const realtime = useMemo(() => displayedRealtime(snapshot, now.getTime()), [snapshot, now]);
  const departures = dataState.status === "ready" ? dataState.data.departures : null;
  const predict = useMemo(
    () =>
      realtime.response === null || departures === null
        ? undefined
        : createPredictions(realtime.response, departures),
    [realtime.response, departures],
  );
  const board = useMemo(() => boardAt?.(now, predict) ?? null, [boardAt, now, predict]);

  const screen = stopScreen(indexState, dataState, stopAreaId);
  useDocumentTitle(
    screen.status === "ready" && stopArea
      ? documentTitle({ name: "stop", stopAreaId }, stopArea.name)
      : null,
  );
  if (screen.status !== "ready" || !stopArea || !board) {
    return (
      <StopScreenState
        screen={screen.status === "ready" ? { status: "loading" } : screen}
        onRetry={() => {
          searchIndexLoader.load();
          setAttempt((count) => count + 1);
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
        board={board}
        now={now}
        view={view}
        realtime={realtime.status}
        onViewChange={(next) => {
          setView(next);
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
      />
    </Page>
  );
}
