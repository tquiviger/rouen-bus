import type { Line, LineDetails, ServiceDates } from "@rouen-bus/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LineBadge } from "../components/LineBadge.tsx";
import { type LoadFailure, loadFailure } from "../components/loadFailure.ts";
import { LineSkeleton, TimetableSkeleton } from "../components/Skeleton.tsx";
import { ErrorState } from "../components/States.tsx";
import { Tabs } from "../components/Tabs.tsx";
import { documentTitle } from "../layout/documentTitle.ts";
import { useDocumentTitle } from "../layout/useDocumentTitle.ts";
import { DirectionBox } from "../line/DirectionBox.tsx";
import { LineStopList } from "../line/LineStopList.tsx";
import {
  LineTimetable,
  type LineTimetableProps,
  type TimetableScroll,
} from "../line/LineTimetable.tsx";
import { type LineData, latestOnly, loadLineData } from "../line/lineData.ts";
import { directionEnds, nextDirection, stopRows } from "../line/lineStops.ts";
import { fetchServiceDates } from "../line/serviceDates.ts";
import { LineMapPanel } from "../map/LineMapPanel.tsx";
import lineStyles from "./LinePage.module.css";
import { NotFoundPage } from "./NotFoundPage.tsx";
import { Page } from "./Page.tsx";

type PageState = LineData | { status: "loading" } | { status: "error"; failure: LoadFailure };

/** Écran d'une ligne : parcours et grille horaire de chaque sens. */
export default function LinePage({ lineId }: { lineId: string }) {
  const [state, setState] = useState<PageState>({ status: "loading" });
  // Une réponse arrivée après un nouvel essai ou un changement de ligne est ignorée.
  const [requests] = useState(() => latestOnly<LineData>());

  const load = useCallback(() => {
    setState({ status: "loading" });
    requests.run(loadLineData(lineId), setState, (error) =>
      setState({ status: "error", failure: loadFailure(error) }),
    );
  }, [lineId, requests]);

  useEffect(() => {
    load();
    return requests.cancel;
  }, [load, requests]);

  return <LineScreen state={state} onRetry={load} />;
}

/** Écran ligne selon l'état de son chargement. */
export function LineScreen({ state, onRetry }: { state: PageState; onRetry: () => void }) {
  switch (state.status) {
    case "loading":
      return <LineSkeleton />;
    case "error":
      return (
        <Page title="Ligne">
          <ErrorState failure={state.failure} onRetry={onRetry} />
        </Page>
      );
    case "notFound":
      return <NotFoundPage kind="line" />;
    case "ready":
      return <LineView details={state.details} linesById={state.linesById} />;
  }
}

export type LineTab = "stops" | "timetable" | "map";

export type LineViewProps = {
  details: LineDetails;
  linesById: ReadonlyMap<string, Line>;
  initialTab?: LineTab;
  /** Fournies par les tests ; sinon téléchargées à la première ouverture de l'onglet Horaires. */
  serviceDates?: ServiceDates | undefined;
  clock?: (() => Date) | undefined;
};

/** Ligne chargée : en-tête, sens affiché, onglets Arrêts, Horaires et Carte. */
export function LineView({
  details,
  linesById,
  initialTab = "stops",
  serviceDates,
  clock,
}: LineViewProps) {
  const [directionIndex, setDirectionIndex] = useState(0);
  const [tab, setTab] = useState<string>(initialTab);
  // Gardée d'un onglet et d'un sens à l'autre. null : date de service en cours.
  const [date, setDate] = useState<string | null>(null);
  const timetableScroll = useRef<TimetableScroll>(null);
  const [serviceDatesState, retryServiceDates] = useServiceDates(tab === "timetable", serviceDates);
  const { line } = details;
  const rows = useMemo(
    () => stopRows(details, directionIndex, linesById),
    [details, directionIndex, linesById],
  );
  const next = nextDirection(details, directionIndex);
  const { from, to } = directionEnds(details, directionIndex);
  useDocumentTitle(documentTitle({ name: "line", lineId: line.id }, line.shortName));

  return (
    <Page
      title={
        <span className={lineStyles.title}>
          <LineBadge
            shortName={line.shortName}
            color={line.color}
            textColor={line.textColor}
            size="lg"
          />
          <span>{line.longName}</span>
        </span>
      }
    >
      <DirectionBox
        from={from}
        to={to}
        onSwap={next === null ? undefined : () => setDirectionIndex(next)}
      />
      <Tabs
        label="Vue de la ligne"
        selectedId={tab}
        onSelect={setTab}
        tabs={[
          { id: "stops", label: "Arrêts", panel: <LineStopList rows={rows} color={line.color} /> },
          {
            id: "timetable",
            label: "Horaires",
            panel: (
              <TimetablePanel
                state={serviceDatesState}
                retry={retryServiceDates}
                details={details}
                directionIndex={directionIndex}
                date={date}
                onDateChange={setDate}
                scrollMemory={timetableScroll}
                clock={clock}
              />
            ),
          },
          {
            id: "map",
            label: "Carte",
            panel: (
              <LineMapPanel
                details={details}
                directionIndex={directionIndex}
                onShowStops={() => setTab("stops")}
              />
            ),
          },
        ]}
      />
    </Page>
  );
}

type ServiceDatesState =
  | { status: "loading" }
  | { status: "ready"; serviceDates: ServiceDates }
  | { status: "error"; failure: LoadFailure };

/**
 * Dates des services, téléchargées à la première ouverture de l'onglet Horaires puis gardées
 * tant que l'écran ligne reste monté : revenir sur l'onglet ne recharge rien.
 */
function useServiceDates(
  wanted: boolean,
  given: ServiceDates | undefined,
): [ServiceDatesState, () => void] {
  const [state, setState] = useState<ServiceDatesState>(
    given ? { status: "ready", serviceDates: given } : { status: "loading" },
  );
  const [attempt, setAttempt] = useState(0);
  const ready = state.status === "ready";

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt relance le chargement.
  useEffect(() => {
    if (!wanted || ready) return;
    let active = true;
    setState({ status: "loading" });
    fetchServiceDates().then(
      (serviceDates) => active && setState({ status: "ready", serviceDates }),
      (error: unknown) => active && setState({ status: "error", failure: loadFailure(error) }),
    );
    return () => {
      active = false;
    };
  }, [wanted, ready, attempt]);

  return [state, () => setAttempt((count) => count + 1)];
}

type TimetablePanelProps = Omit<LineTimetableProps, "serviceDates"> & {
  state: ServiceDatesState;
  retry: () => void;
};

export function TimetablePanel({ state, retry, ...props }: TimetablePanelProps) {
  switch (state.status) {
    case "loading":
      return <TimetableSkeleton />;
    case "error":
      return <ErrorState failure={state.failure} onRetry={retry} />;
    case "ready":
      return <LineTimetable {...props} serviceDates={state.serviceDates} />;
  }
}
