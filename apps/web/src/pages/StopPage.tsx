import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { FavouriteToggle } from "../favourites/FavouriteToggle.tsx";
import { type Favourite, favouritesStore, useFavourites } from "../favourites/favouritesStore.ts";
import { StorageNotice } from "../favourites/StorageNotice.tsx";
import { Link } from "../router/Router.tsx";
import { searchIndexLoader } from "../search/searchIndexLoader.ts";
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
import styles from "./Page.module.css";
import { Page } from "./Page.tsx";
import { PageLoading } from "./PageLoading.tsx";

/**
 * Les attentes se comptent en minutes entières : un rafraîchissement par demi-minute suffit. Le
 * temps réel est relu au même rythme, que la fonction et le CDN gardent 20 s en cache.
 */
const TICK_MS = 30_000;

const NO_REALTIME: RealtimeSnapshot = { response: null, receivedAtMs: null, settled: false };

type DataState =
  | { status: "loading" }
  | { status: "ready"; data: StopData }
  | { status: "notFound" }
  | { status: "error" };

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
        setDataState({ status: error instanceof StopNotFoundError ? "notFound" : "error" }),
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

  if (indexState.status === "error" || dataState.status === "error") {
    return (
      <Page title="Arrêt">
        <div className={styles.error}>
          <p>Les horaires de cet arrêt n'ont pas pu être chargés.</p>
          <button
            type="button"
            className={styles.retry}
            onClick={() => {
              searchIndexLoader.load();
              setAttempt((count) => count + 1);
            }}
          >
            Réessayer
          </button>
        </div>
      </Page>
    );
  }

  if (dataState.status === "notFound" || (index && !stopArea)) {
    return (
      <Page title="Arrêt introuvable">
        <p>
          Cet arrêt n'existe pas ou plus.{" "}
          <Link to={{ name: "search" }} className={styles.link}>
            Rechercher un arrêt
          </Link>
        </p>
      </Page>
    );
  }

  if (!stopArea || !board) {
    return (
      <Page title="Arrêt">
        <PageLoading />
      </Page>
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
