import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Link } from "../router/Router.tsx";
import { searchIndexLoader } from "../search/searchIndexLoader.ts";
import { StopBoardView } from "../stop/StopBoardView.tsx";
import { createStopBoard } from "../stop/stopBoard.ts";
import { loadStopData, type StopData, StopNotFoundError } from "../stop/stopData.ts";
import { browserStorage, readStopView, writeStopView } from "../stop/stopViewPreference.ts";
import styles from "./Page.module.css";
import { Page } from "./Page.tsx";
import { PageLoading } from "./PageLoading.tsx";

/** Les attentes se comptent en minutes entières : un rafraîchissement par demi-minute suffit. */
const CLOCK_TICK_MS = 30_000;

type DataState =
  | { status: "loading" }
  | { status: "ready"; data: StopData }
  | { status: "notFound" }
  | { status: "error" };

/** Heure courante, à l'arrêt pendant que l'onglet est caché et remise à jour dès son retour. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      clearInterval(timer);
      setNow(new Date());
      timer = setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    };
    const onVisibilityChange = () => {
      if (document.hidden) clearInterval(timer);
      else start();
    };
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);
  return now;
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
  const now = useNow();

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
  const board = useMemo(() => boardAt?.(now) ?? null, [boardAt, now]);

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

  return (
    <Page title={stopArea.name} subtitle={stopArea.commune ?? undefined}>
      <StopBoardView
        board={board}
        now={now}
        view={view}
        onViewChange={(next) => {
          setView(next);
          writeStopView(browserStorage(), next);
        }}
      />
    </Page>
  );
}
