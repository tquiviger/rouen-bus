import type { LineDetails } from "@rouen-bus/core";
import {
  type ComponentType,
  type CSSProperties,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type LoadFailure, loadFailure } from "../components/loadFailure.ts";
import { MapSkeleton } from "../components/Skeleton.tsx";
import { EmptyState, ErrorState, retryFrom } from "../components/States.tsx";
import type { LineMapProps, MapOutcome } from "./LineMap.tsx";
import styles from "./LineMapPanel.module.css";
import { lineMapData } from "./lineMapData.ts";
import type { MapFocus } from "./mapFocus.ts";
import { createModuleLoader, hasWebgl2, type ModuleLoader } from "./moduleLoader.ts";
import type { VehicleSummary } from "./vehicleDisplay.ts";

export type LineMapModule = { default: ComponentType<LineMapProps> };

/** Le seul import de LineMap.tsx : MapLibre n'entre dans aucun graphe statique (#27). */
export const lineMapLoader = createModuleLoader<LineMapModule>(() => import("./LineMap.tsx"));

export type MapPanelState =
  | { status: "loading" }
  | { status: "ready" }
  | { status: "noWebgl" }
  /** Fichier de la ligne introuvable : un nouvel essai n'y changerait rien. */
  | { status: "unavailable" }
  | { status: "error"; failure: LoadFailure };

export type LineMapPanelProps = {
  details: LineDetails;
  /** -1 : sens absent du fichier de la ligne, carte sans tracé. */
  directionIndex: number;
  /** Ouvre l'onglet Arrêts, équivalent de la carte sans WebGL. */
  onShowStops?: () => void;
  /** Page arrêt : carte d'un sens mise au point sur sa zone d'arrêt, de hauteur fixe. */
  focus?: MapFocus;
  /** Nom de la région, mapLabel par défaut. */
  label?: string;
  /** Remplacés par les tests. */
  loader?: ModuleLoader<LineMapModule>;
  webgl?: () => boolean;
};

/**
 * Onglet Carte, ou carte d'un sens de la page arrêt : télécharge MapLibre à sa première
 * ouverture, puis montre le tracé du sens et ses zones d'arrêt.
 * Un échec du module ou du fond de carte propose de réessayer.
 */
export function LineMapPanel({
  details,
  directionIndex,
  onShowStops,
  focus,
  label,
  loader = lineMapLoader,
  webgl = hasWebgl2,
}: LineMapPanelProps) {
  const [state, setState] = useState<MapPanelState>({ status: "loading" });
  const [module, setModule] = useState<LineMapModule | null>(null);
  // Change la clé de la carte : un nouvel essai la recrée et recharge le fond de carte.
  const [attempt, setAttempt] = useState(0);
  const [vehicleSummary, setVehicleSummary] = useState<VehicleSummary>(NO_SUMMARY);
  const focusStopAreaId = focus?.stopArea.id;
  const data = useMemo(
    () => lineMapData(details, directionIndex, focusStopAreaId),
    [details, directionIndex, focusStopAreaId],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt relance le chargement.
  useEffect(() => {
    if (!webgl()) {
      setState({ status: "noWebgl" });
      return;
    }
    let active = true;
    loader.load().then(
      (loaded) => active && setModule(loaded),
      (error: unknown) => active && setState({ status: "error", failure: loadFailure(error) }),
    );
    return () => {
      active = false;
    };
  }, [loader, webgl, attempt]);

  const onOutcome = (outcome: MapOutcome) =>
    setState(
      outcome.status === "error"
        ? { status: "error", failure: loadFailure(outcome.error) }
        : { status: outcome.status },
    );

  const MapView = module?.default;
  return (
    <MapPanelView
      state={state}
      label={label ?? mapLabel(details, directionIndex)}
      vehicleSummary={vehicleSummary}
      onRetry={() => {
        setState({ status: "loading" });
        setAttempt((count) => count + 1);
      }}
      onShowStops={onShowStops}
      fixedHeight={focus !== undefined}
    >
      {MapView && (
        <MapView
          key={attempt}
          data={data}
          color={details.line.color}
          lineId={details.line.id}
          direction={details.directions[directionIndex]?.direction ?? null}
          onOutcome={onOutcome}
          onVehicleSummary={setVehicleSummary}
          focus={focus}
        />
      )}
    </MapPanelView>
  );
}

export const NO_SUMMARY: VehicleSummary = { status: "", age: "" };

/** Nom de la région de la carte pour les lecteurs d'écran. */
export function mapLabel(details: LineDetails, directionIndex: number): string {
  const direction = details.directions[directionIndex];
  const name = `Carte de la ligne ${details.line.shortName}`;
  return direction ? `${name}, vers ${direction.label}` : name;
}

export type MapPanelViewProps = {
  state: MapPanelState;
  label: string;
  /** Texte sous la carte, vide tant que les véhicules n'ont rien à dire. */
  vehicleSummary: VehicleSummary;
  onRetry: () => void;
  /** Équivalent de la carte sans WebGL. Sans lui, le message est seul. */
  onShowStops?: (() => void) | undefined;
  /** Hauteur fixe, sous une rangée de la page arrêt, au lieu de la hauteur d'écran restante. */
  fixedHeight?: boolean;
  /** La carte, absente tant que son module n'est pas là. */
  children?: ReactNode;
};

/** Cadre de la carte, ou le message qui la remplace. */
export function MapPanelView({
  state,
  label,
  vehicleSummary,
  onRetry,
  onShowStops,
  fixedHeight = false,
  children,
}: MapPanelViewProps) {
  if (state.status === "noWebgl") {
    return (
      <EmptyState
        action={
          onShowStops && (
            <button
              type="button"
              className={styles.showStops}
              onClick={(event) => retryFrom(event.currentTarget, onShowStops)}
            >
              Voir la liste des arrêts
            </button>
          )
        }
      >
        La carte ne peut pas s'afficher sur cet appareil.
      </EmptyState>
    );
  }
  if (state.status === "unavailable") {
    return <EmptyState announce>La carte de cette ligne est indisponible.</EmptyState>;
  }
  if (state.status === "error") return <ErrorState failure={state.failure} onRetry={onRetry} />;
  return (
    <MapFrame label={label} summary={vehicleSummary} fixedHeight={fixedHeight}>
      {children}
      {state.status === "loading" && (
        <div className={styles.overlay}>
          <MapSkeleton />
        </div>
      )}
    </MapFrame>
  );
}

/**
 * Région qui occupe la hauteur d'écran restant sous les onglets, résumé compris, ou carte de
 * hauteur fixe suivie du résumé. Seul l'état du résumé est une zone live, rendue en permanence : il ne change, et ne
 * s'annonce, qu'avec le nombre de véhicules ou leur état. L'âge du relevé et les phrases des
 * passages, hors de la zone, se lisent sans s'annoncer à chaque battement.
 */
function MapFrame({
  label,
  summary,
  fixedHeight,
  children,
}: {
  label: string;
  summary: VehicleSummary;
  fixedHeight: boolean;
  children: ReactNode;
}) {
  const frame = useRef<HTMLElement>(null);
  const [top, setTop] = useState<number | null>(null);

  useLayoutEffect(() => {
    if (fixedHeight) return;
    const measure = () => {
      const element = frame.current;
      if (element) setTop(element.getBoundingClientRect().top + window.scrollY);
    };
    measure();
    // Le contenu au-dessus change de hauteur sans redimensionner la fenêtre : titre recomposé à
    // l'arrivée de la police, encadré De / Vers au changement de sens. Mesurer la même valeur
    // n'entraîne pas de nouveau rendu : pas de boucle avec la hauteur du cadre.
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, [fixedHeight]);

  return (
    <section
      ref={frame}
      aria-label={label}
      className={fixedHeight ? `${styles.frame} ${styles.fixed}` : styles.frame}
      style={top === null ? undefined : ({ "--map-top": `${top}px` } as CSSProperties)}
    >
      <div className={styles.map}>{children}</div>
      <p className={styles.summary}>
        <span role="status">{summary.status}</span>
        {summary.age && ` ${summary.age}`}
      </p>
      {summary.followed && summary.followed.length > 0 && (
        <ul className={styles.followed}>
          {summary.followed.map((sentence, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: une phrase par passage, à sa place dans la liste.
            <li key={index}>{sentence}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
