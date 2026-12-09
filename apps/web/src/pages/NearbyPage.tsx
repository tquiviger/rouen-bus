import { type RefObject, useEffect, useId, useMemo, useRef, useSyncExternalStore } from "react";
import cardStyles from "../components/Card.module.css";
import listStyles from "../components/List.module.css";
import { CardSkeleton } from "../components/Skeleton.tsx";
import { EmptyState, ErrorState, retryFrom } from "../components/States.tsx";
import { browserGeolocation, createLocator, type UserPosition } from "../nearby/locator.ts";
import { type NearbyCard, nearbyCards, nearbyStopAreaIds } from "../nearby/nearbyCards.ts";
import { formatDistance } from "../nearby/nearbyStopAreas.ts";
import {
  type NearbyRefresh,
  type NearbyView,
  nearbyStatus,
  nearbyView,
} from "../nearby/nearbyView.ts";
import { Link } from "../router/Router.tsx";
import { searchIndexLoader } from "../search/searchIndexLoader.ts";
import { StopAreaCard, StopAreaCardFrame } from "../stop/StopAreaCard.tsx";
import { type StopAreaState, useStopAreaFeeds } from "../stop/stopAreaFeeds.ts";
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
  // Une nouvelle position remplace la liste : les zones qui en sortent cessent d'être sondées.
  const { now, stopAreas, retry } = useStopAreaFeeds(
    nearbyStopAreaIds(view),
    indexState.status === "ready" ? indexState.index.lines : null,
  );
  return (
    <NearbyScreen
      view={view}
      stopAreas={stopAreas}
      now={now}
      onLocate={locator.locate}
      onRetryIndex={searchIndexLoader.load}
      onRetryDepartures={retry}
    />
  );
}

type Actions = {
  onLocate: () => void;
  onRetryIndex: () => void;
  /** Relance les départs en échec des arrêts de la liste. */
  onRetryDepartures: () => void;
};

/** Rendu d'un état de l'écran, sans géolocalisation ni chargement : rendu tel quel dans les tests. */
export function NearbyScreen({
  view,
  stopAreas,
  now,
  ...actions
}: {
  view: NearbyView;
  /** Départs et temps réel des zones de la liste, par identifiant. */
  stopAreas: ReadonlyMap<string, StopAreaState>;
  now: Date;
} & Actions) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shownPosition = view.kind === "results" ? view.position : null;
  // Position déjà à l'écran à l'ouverture (retour arrière) : le focus reste où le routeur le met.
  const focusedFor = useRef<UserPosition | null>(shownPosition);
  useEffect(() => {
    if (shownPosition === null || shownPosition === focusedFor.current) return;
    focusedFor.current = shownPosition;
    titleRef.current?.focus();
  }, [shownPosition]);
  const cards =
    view.kind === "results" && view.nearby.kind !== "outside"
      ? nearbyCards(view.nearby.stopAreas, stopAreas)
      : [];

  return (
    <Page title="Arrêts à proximité">
      {/* Toujours rendue : une zone live qui apparaît n'est pas toujours annoncée. */}
      <p role="status" className="visually-hidden">
        {nearbyStatus(view, cards)}
      </p>
      <NearbyContent view={view} cards={cards} now={now} titleRef={titleRef} {...actions} />
    </Page>
  );
}

function NearbyContent({
  view,
  cards,
  now,
  titleRef,
  onLocate,
  onRetryIndex,
  onRetryDepartures,
}: {
  view: NearbyView;
  cards: readonly NearbyCard[];
  now: Date;
  titleRef: RefObject<HTMLHeadingElement | null>;
} & Actions) {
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
            cards={cards}
            now={now}
            titleRef={titleRef}
            onRetry={onRetryDepartures}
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
  cards,
  now,
  titleRef,
  onRetry,
}: {
  title: string;
  cards: readonly NearbyCard[];
  now: Date;
  titleRef: RefObject<HTMLHeadingElement | null>;
  onRetry: () => void;
}) {
  const titleId = useId();
  const hasRealtime = cards.some(
    (card) => card.status === "ready" && (card.realtime === "live" || card.realtime === "partial"),
  );
  return (
    <section>
      <h2 id={titleId} ref={titleRef} tabIndex={-1} className={listStyles.title}>
        {title}
      </h2>
      <p className={styles.note}>Distance à vol d'oiseau, pas le trajet à pied.</p>
      <ul aria-labelledby={titleId} className={listStyles.list}>
        {cards.map((card) => (
          <li key={card.stopArea.id} className={listStyles.item}>
            <NearbyCardView card={card} now={now} onRetry={onRetry} />
          </li>
        ))}
      </ul>
      {hasRealtime && <p className={styles.note}>Les horaires sans icône sont théoriques.</p>}
    </section>
  );
}

/** La carte d'un favori d'arrêt, avec la distance. Rien n'y est annoncé : elle se rafraîchit. */
function NearbyCardView({
  card,
  now,
  onRetry,
}: {
  card: NearbyCard;
  now: Date;
  onRetry: () => void;
}) {
  const { stopArea } = card;
  const heading = {
    stopAreaId: stopArea.id,
    name: stopArea.name,
    commune: stopArea.commune,
    distance: formatDistance(card.distance),
  };
  switch (card.status) {
    case "ready":
      return <StopAreaCard {...heading} departures={card.departures} now={now} />;
    case "loading":
      return (
        <StopAreaCardFrame {...heading}>
          <CardSkeleton />
        </StopAreaCardFrame>
      );
    case "error":
      return (
        <StopAreaCardFrame {...heading}>
          <ErrorState
            failure={card.failure}
            onRetry={onRetry}
            announce={false}
            // Le bouton relance toutes les cartes en erreur, pas seulement celle-ci.
            retryLabel="le chargement des horaires"
          />
        </StopAreaCardFrame>
      );
    case "unavailable":
      return (
        <StopAreaCardFrame {...heading}>
          <p className={cardStyles.notice}>Horaires indisponibles pour cet arrêt.</p>
        </StopAreaCardFrame>
      );
  }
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
