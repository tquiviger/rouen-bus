import type { Line, StopDepartures } from "@rouen-bus/core";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { type LoadFailure, loadFailure } from "../components/loadFailure.ts";
import { searchIndexLoader } from "../search/searchIndexLoader.ts";
import {
  createRealtimePoller,
  documentVisibility,
  fetchStopRealtime,
  type RealtimePoller,
  startTicker,
} from "./livePolling.ts";
import {
  displayedRealtime,
  type RealtimeDisplayStatus,
  type RealtimeSnapshot,
} from "./realtimeDisplay.ts";
import { createPredictions } from "./realtimeJoin.ts";
import { createStopBoard, type StopBoard } from "./stopBoard.ts";
import { loadStopData, type StopData, StopNotFoundError } from "./stopData.ts";

/**
 * Les attentes se comptent en minutes entières : un rafraîchissement par demi-minute suffit. Le
 * temps réel est relu au même rythme, que la fonction et le CDN gardent 20 s en cache.
 */
const TICK_MS = 30_000;

/** Départs d'une zone d'arrêt suivie. « notFound » : absente du flux en place. */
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

export type Loaded =
  | { status: "notFound" }
  | { status: "error"; failure: LoadFailure }
  | { status: "ready"; data: StopData };

export type StopAreaFeedsDeps = {
  load: (stopAreaId: string) => Promise<StopData>;
  /** Crée le sondage temps réel d'une zone, qui publie lui-même ses réponses. */
  poll: (stopAreaId: string) => RealtimePoller;
  onLoaded: (stopAreaId: string, loaded: Loaded) => void;
  /** La zone a quitté la liste suivie : son état peut être oublié. */
  onRemoved: (stopAreaId: string) => void;
  /** Relance demandée par l'usager : la zone repasse visiblement en chargement. */
  onLoading: (stopAreaId: string) => void;
  /**
   * true (défaut) : une zone n'est sondée qu'une fois connue de l'index. false : sondage dès
   * l'ajout, en parallèle de l'index et des départs (page arrêt ouverte par un lien).
   */
  requireKnown?: boolean;
};

export type StopAreaFeeds = {
  /**
   * Aligne les zones suivies sur `stopAreaIds` : seules les zones ajoutées démarrent, seules les
   * retirées s'arrêtent. `known` : zones de l'index, null tant qu'il n'est pas chargé.
   */
  sync: (stopAreaIds: readonly string[], known: ReadonlySet<string> | null) => void;
  /** Battement : relance les chargements en erreur et rafraîchit les sondages. */
  tick: () => void;
  /** Relance tout de suite les chargements en erreur, à la demande de l'usager. */
  retry: () => void;
  stop: () => void;
};

type Feed = {
  status: "loading" | Loaded["status"];
  poller: RealtimePoller | null;
  /** Dernier échec publié, pour ne pas republier le même à chaque battement. */
  failure: LoadFailure | null;
};

/**
 * Départs et sondage temps réel de chaque zone d'arrêt suivie. Une zone absente de l'index ou des
 * fichiers de départs n'est pas sondée.
 */
export function createStopAreaFeeds(deps: StopAreaFeedsDeps): StopAreaFeeds {
  const feeds = new Map<string, Feed>();
  let known: ReadonlySet<string> | null = null;
  const requireKnown = deps.requireKnown ?? true;

  const updatePolling = (id: string, feed: Feed) => {
    const wanted = (!requireKnown || known?.has(id) === true) && feed.status !== "notFound";
    if (wanted && feed.poller === null) {
      feed.poller = deps.poll(id);
      feed.poller.refresh();
    } else if (!wanted && feed.poller !== null) {
      feed.poller.stop();
      feed.poller = null;
    }
  };

  const load = (id: string, feed: Feed) => {
    feed.status = "loading";
    const settle = (loaded: Loaded) => {
      // Zone retirée ou suivi arrêté entre-temps.
      if (feeds.get(id) !== feed) return;
      feed.status = loaded.status;
      const failure = loaded.status === "error" ? loaded.failure : null;
      const repeated = failure !== null && failure === feed.failure;
      feed.failure = failure;
      if (repeated) return;
      deps.onLoaded(id, loaded);
      updatePolling(id, feed);
    };
    deps.load(id).then(
      (data) => settle({ status: "ready", data }),
      (error: unknown) =>
        settle(
          error instanceof StopNotFoundError
            ? { status: "notFound" }
            : { status: "error", failure: loadFailure(error) },
        ),
    );
  };

  return {
    sync: (stopAreaIds, nextKnown) => {
      known = nextKnown;
      const wanted = new Set(stopAreaIds);
      for (const [id, feed] of feeds) {
        if (wanted.has(id)) continue;
        feed.poller?.stop();
        feeds.delete(id);
        deps.onRemoved(id);
      }
      for (const id of wanted) {
        if (feeds.has(id)) continue;
        const feed: Feed = { status: "loading", poller: null, failure: null };
        feeds.set(id, feed);
        load(id, feed);
      }
      for (const [id, feed] of feeds) updatePolling(id, feed);
    },
    tick: () => {
      for (const [id, feed] of feeds) {
        if (feed.status === "error") load(id, feed);
        feed.poller?.refresh();
      }
    },
    retry: () => {
      for (const [id, feed] of feeds) {
        if (feed.status !== "error") continue;
        // La zone repasse en chargement à l'écran : son prochain échec doit s'afficher.
        feed.failure = null;
        deps.onLoading(id);
        load(id, feed);
      }
    },
    stop: () => {
      for (const feed of feeds.values()) feed.poller?.stop();
      feeds.clear();
    },
  };
}

const withoutKey = <T>(map: ReadonlyMap<string, T>, key: string): ReadonlyMap<string, T> => {
  const next = new Map(map);
  next.delete(key);
  return next;
};

/**
 * Départs et temps réel d'une liste quelconque de zones d'arrêt : un chargement et un sondage par
 * zone, même si la liste la cite deux fois. Le sondage attend l'index, sauf avec `requireKnown: false`. Rien ne tourne pendant que
 * l'onglet est caché. Une zone absente de `stopAreas` est en chargement.
 */
export function useStopAreaFeeds(
  stopAreaIds: readonly string[],
  lines: readonly Line[] | null,
  { requireKnown = true }: { requireKnown?: boolean } = {},
): { now: Date; stopAreas: ReadonlyMap<string, StopAreaState>; retry: () => void } {
  const [now, setNow] = useState(() => new Date());
  const [loaded, setLoaded] = useState<ReadonlyMap<string, Loaded>>(new Map());
  const [snapshots, setSnapshots] = useState<ReadonlyMap<string, RealtimeSnapshot>>(new Map());
  const indexState = useSyncExternalStore(
    searchIndexLoader.subscribe,
    searchIndexLoader.getState,
    searchIndexLoader.getState,
  );
  const known = useMemo(
    () =>
      indexState.status === "ready"
        ? new Set(indexState.index.stopAreas.map((area) => area.id))
        : null,
    [indexState],
  );
  const feedsRef = useRef<StopAreaFeeds | null>(null);
  // Clé stable et sans séparateur ambigu : un nouveau tableau aux mêmes zones ne change rien.
  const idsKey = JSON.stringify(stopAreaIds);

  useEffect(() => {
    const feeds = createStopAreaFeeds({
      load: (id) => loadStopData(id),
      poll: (id) =>
        createRealtimePoller(
          (signal) => fetchStopRealtime(id, signal),
          (snapshot) => setSnapshots((previous) => new Map(previous).set(id, snapshot)),
        ),
      onLoaded: (id, value) => setLoaded((previous) => new Map(previous).set(id, value)),
      onRemoved: (id) => {
        setLoaded((previous) => withoutKey(previous, id));
        setSnapshots((previous) => withoutKey(previous, id));
      },
      // Une zone sans état chargé s'affiche en chargement.
      onLoading: (id) => setLoaded((previous) => withoutKey(previous, id)),
      requireKnown,
    });
    feedsRef.current = feeds;
    const stopTicker = startTicker(TICK_MS, documentVisibility, () => {
      setNow(new Date());
      feeds.tick();
    });
    return () => {
      stopTicker();
      feeds.stop();
      feedsRef.current = null;
    };
  }, [requireKnown]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: requireKnown recrée le suivi, à réaligner.
  useEffect(() => {
    feedsRef.current?.sync(JSON.parse(idsKey) as string[], known);
  }, [idsKey, known, requireKnown]);

  const boards = useMemo(() => {
    const result = new Map<string, ReturnType<typeof createStopBoard>>();
    if (lines === null) return result;
    for (const [id, state] of loaded) {
      if (state.status === "ready") result.set(id, createStopBoard({ ...state.data, lines }));
    }
    return result;
  }, [loaded, lines]);

  const stopAreas = useMemo(() => {
    const result = new Map<string, StopAreaState>();
    for (const [id, state] of loaded) {
      const boardAt = boards.get(id);
      if (state.status !== "ready") result.set(id, state);
      else if (boardAt) {
        const realtime = displayedRealtime(
          snapshots.get(id) ?? { response: null, receivedAtMs: null, settled: false },
          now.getTime(),
        );
        const predict =
          realtime.response === null
            ? undefined
            : createPredictions(realtime.response, state.data.departures);
        result.set(id, {
          status: "ready",
          departures: state.data.departures,
          board: boardAt(now, predict),
          realtime: realtime.status,
        });
      }
    }
    return result;
  }, [loaded, boards, snapshots, now]);

  const retry = useCallback(() => feedsRef.current?.retry(), []);
  return { now, stopAreas, retry };
}
