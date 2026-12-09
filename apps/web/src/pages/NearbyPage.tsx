import { type RefObject, useEffect, useId, useMemo, useRef, useSyncExternalStore } from "react";
import { LineBadge } from "../components/LineBadge.tsx";
import listStyles from "../components/List.module.css";
import { EmptyState, ErrorState, retryFrom } from "../components/States.tsx";
import { browserGeolocation, createLocator, type UserPosition } from "../nearby/locator.ts";
import { formatDistance, type NearbyStopArea } from "../nearby/nearbyStopAreas.ts";
import {
  type NearbyRefresh,
  type NearbyView,
  nearbyStatus,
  nearbyView,
} from "../nearby/nearbyView.ts";
import { Link } from "../router/Router.tsx";
import { searchIndexLoader } from "../search/searchIndexLoader.ts";
import styles from "./NearbyPage.module.css";
import pageStyles from "./Page.module.css";
import { Page } from "./Page.tsx";

// Survit au démontage de l'écran : un retour arrière depuis une page arrêt retrouve la liste.
const locator = createLocator(browserGeolocation());

/** Écran des arrêts à proximité. Chargé à la demande, depuis le lien de l'accueil. */
export default function NearbyPage() {
  const locatorState = useSyncExternalStore(locator.subscribe, locator.getState, locator.getState);
  const indexState = useSyncExternalStore(
    searchIndexLoader.subscribe,
    searchIndexLoader.getState,
    searchIndexLoader.getState,
  );
  useEffect(() => locator.start(), []);
  useEffect(() => searchIndexLoader.load(), []);
  const view = useMemo(() => nearbyView(locatorState, indexState), [locatorState, indexState]);
  return (
    <NearbyScreen view={view} onLocate={locator.locate} onRetryIndex={searchIndexLoader.load} />
  );
}

/** Rendu d'un état de l'écran, sans géolocalisation ni chargement : rendu tel quel dans les tests. */
export function NearbyScreen({
  view,
  onLocate,
  onRetryIndex,
}: {
  view: NearbyView;
  onLocate: () => void;
  onRetryIndex: () => void;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shownPosition = view.kind === "results" ? view.position : null;
  // Position déjà à l'écran à l'ouverture (retour arrière) : le focus reste où le routeur le met.
  const focusedFor = useRef<UserPosition | null>(shownPosition);
  useEffect(() => {
    if (shownPosition === null || shownPosition === focusedFor.current) return;
    focusedFor.current = shownPosition;
    titleRef.current?.focus();
  }, [shownPosition]);

  return (
    <Page title="Arrêts à proximité">
      {/* Toujours rendue : une zone live qui apparaît n'est pas toujours annoncée. */}
      <p role="status" className="visually-hidden">
        {nearbyStatus(view)}
      </p>
      <NearbyContent
        view={view}
        onLocate={onLocate}
        onRetryIndex={onRetryIndex}
        titleRef={titleRef}
      />
    </Page>
  );
}

function NearbyContent({
  view,
  onLocate,
  onRetryIndex,
  titleRef,
}: {
  view: NearbyView;
  onLocate: () => void;
  onRetryIndex: () => void;
  titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  switch (view.kind) {
    case "waiting":
      return null;
    case "prompt":
      return (
        <div className={styles.block}>
          <p className={styles.text}>
            Votre position sert à trouver les arrêts les plus proches. Elle reste sur votre
            appareil.
          </p>
          <LocateButton onLocate={onLocate}>Utiliser ma position</LocateButton>
        </div>
      );
    case "locating":
      return <p className={pageStyles.loading}>Recherche de votre position…</p>;
    case "indexLoading":
      return <p className={pageStyles.loading}>Recherche des arrêts…</p>;
    case "indexError":
      return <ErrorState failure={view.failure} onRetry={onRetryIndex} />;
    case "denied":
      return (
        <EmptyState
          action={
            <>
              <SearchLink />
              <LocateButton onLocate={onLocate}>Réessayer</LocateButton>
            </>
          }
        >
          {DENIED}
        </EmptyState>
      );
    case "failed":
      return (
        <div className={styles.block}>
          <p className={styles.text}>{NOT_FOUND}</p>
          <LocateButton onLocate={onLocate}>Réessayer</LocateButton>
        </div>
      );
    case "results": {
      const { nearby } = view;
      const refresh = <RefreshControl refresh={view.refresh} onLocate={onLocate} />;
      if (nearby.kind === "outside") {
        return (
          <>
            <EmptyState action={<SearchLink />}>Vous semblez hors du réseau Astuce.</EmptyState>
            {refresh}
          </>
        );
      }
      return (
        <div className={styles.block}>
          {nearby.kind === "nearest" && (
            <p className={styles.text}>Aucun arrêt à moins de 1 km. Le plus proche :</p>
          )}
          <NearbyList
            title={nearby.kind === "nearest" ? "Arrêt le plus proche" : "Arrêts à moins de 1 km"}
            stopAreas={nearby.stopAreas}
            titleRef={titleRef}
          />
          {refresh}
        </div>
      );
    }
  }
}

const DENIED =
  "La géolocalisation est refusée. Autorisez-la dans les réglages du site de votre navigateur, ou cherchez un arrêt par son nom.";
const NOT_FOUND = "Votre position est introuvable.";

/** Sous la liste de la dernière position, qui reste affichée pendant et après l'actualisation. */
function RefreshControl({
  refresh,
  onLocate,
}: {
  refresh: NearbyRefresh | null;
  onLocate: () => void;
}) {
  switch (refresh) {
    case "locating":
      return <p className={pageStyles.loading}>Recherche de votre position…</p>;
    case "denied":
    case "failed":
      return (
        <div className={styles.block}>
          <p className={styles.text}>{refresh === "denied" ? DENIED : NOT_FOUND}</p>
          <LocateButton onLocate={onLocate}>Réessayer</LocateButton>
        </div>
      );
    default:
      return <LocateButton onLocate={onLocate}>Actualiser ma position</LocateButton>;
  }
}

function NearbyList({
  title,
  stopAreas,
  titleRef,
}: {
  title: string;
  stopAreas: readonly NearbyStopArea[];
  titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const titleId = useId();
  return (
    <section>
      <h2 id={titleId} ref={titleRef} tabIndex={-1} className={listStyles.title}>
        {title}
      </h2>
      <p className={styles.note}>Distance à vol d'oiseau, pas le trajet à pied.</p>
      <ul aria-labelledby={titleId} className={listStyles.list}>
        {stopAreas.map((nearby) => (
          <li key={nearby.stopArea.id} className={listStyles.item}>
            <NearbyLink nearby={nearby} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function NearbyLink({ nearby: { stopArea, lines, distance } }: { nearby: NearbyStopArea }) {
  return (
    <Link to={{ name: "stop", stopAreaId: stopArea.id }} className={styles.link}>
      <span className={styles.stopText}>
        <span className={styles.stopName}>{stopArea.name}</span>
        {stopArea.commune !== null && (
          <span className={styles.commune}>
            <span className="visually-hidden">, </span>
            {stopArea.commune}
          </span>
        )}
      </span>
      <span className={styles.distance}>
        <span className="visually-hidden">, à </span>
        {formatDistance(distance)}
      </span>
      <span className={styles.badges}>
        {lines.map((line) => (
          <LineBadge
            key={line.id}
            shortName={line.shortName}
            color={line.color}
            textColor={line.textColor}
          />
        ))}
      </span>
    </Link>
  );
}

/** Le bouton disparaît pendant la lecture : le focus passe d'abord sur le contenu de l'écran. */
function LocateButton({ onLocate, children }: { onLocate: () => void; children: string }) {
  return (
    <button
      type="button"
      className={styles.button}
      onClick={(event) => retryFrom(event.currentTarget, onLocate)}
    >
      {children}
    </button>
  );
}

function SearchLink() {
  return (
    <Link to={{ name: "search" }} className={pageStyles.link}>
      Rechercher un arrêt
    </Link>
  );
}
