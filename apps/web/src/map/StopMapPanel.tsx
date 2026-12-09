import type { LineDetails } from "@rouen-bus/core";
import { useEffect, useState } from "react";
import { type LoadFailure, loadFailure } from "../components/loadFailure.ts";
import { type LineData, loadLineData } from "../line/lineData.ts";
import {
  type LineMapModule,
  LineMapPanel,
  lineMapLoader,
  MapPanelView,
  NO_SUMMARY,
} from "./LineMapPanel.tsx";
import type { MapFocus } from "./mapFocus.ts";
import { hasWebgl2, type ModuleLoader } from "./moduleLoader.ts";

export type StopMapPanelProps = {
  lineId: string;
  /** direction_id de la rangée : la carte prend le sens qui le porte dans le fichier de la ligne. */
  direction: 0 | 1 | null;
  /** Nom de la région : la ligne et le sens de la rangée. */
  label: string;
  focus: MapFocus;
  /** Remplacés par les tests. */
  loadLine?: (lineId: string) => Promise<LineData>;
  loader?: ModuleLoader<LineMapModule>;
  webgl?: () => boolean;
};

type LineState = { status: "loading" } | LoadedLineState;

export type LoadedLineState =
  | { status: "ready"; details: LineDetails }
  | { status: "unavailable" }
  | { status: "error"; failure: LoadFailure };

/**
 * Issue du chargement du fichier de la ligne. Introuvable n'est pas un échec : un nouvel essai
 * n'y changerait rien, il n'est pas proposé.
 */
export function loadLineState(
  lineId: string,
  loadLine: (lineId: string) => Promise<LineData>,
): Promise<LoadedLineState> {
  return loadLine(lineId).then(
    (data) =>
      data.status === "ready"
        ? { status: "ready", details: data.details }
        : { status: "unavailable" },
    (error: unknown) => ({ status: "error", failure: loadFailure(error) }),
  );
}

/**
 * Carte d'un sens sous sa rangée de la page arrêt : charge le fichier de la ligne et MapLibre à
 * l'ouverture, en parallèle, puis passe la main au panneau de la page ligne, mis au point.
 */
export function StopMapPanel({
  lineId,
  direction,
  label,
  focus,
  loadLine = loadLineData,
  loader = lineMapLoader,
  webgl = hasWebgl2,
}: StopMapPanelProps) {
  // Test fait au premier appui sur un sens, jamais à l'ouverture de la page.
  const [supported] = useState(webgl);
  const [line, setLine] = useState<LineState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt relance le chargement.
  useEffect(() => {
    if (!supported) return;
    let active = true;
    setLine({ status: "loading" });
    // Le panneau attendra ce même import : il part sans attendre le fichier de la ligne.
    loader.load().catch(() => {});
    loadLineState(lineId, loadLine).then((state) => active && setLine(state));
    return () => {
      active = false;
    };
  }, [supported, lineId, loadLine, loader, attempt]);

  if (supported && line.status === "ready") {
    const directionIndex = line.details.directions.findIndex(
      (candidate) => candidate.direction === direction,
    );
    return (
      <LineMapPanel
        details={line.details}
        directionIndex={directionIndex}
        focus={focus}
        label={label}
        loader={loader}
        webgl={webgl}
      />
    );
  }
  return (
    <MapPanelView
      state={supported ? line : { status: "noWebgl" }}
      label={label}
      vehicleSummary={NO_SUMMARY}
      onRetry={() => setAttempt((count) => count + 1)}
      fixedHeight
    />
  );
}
