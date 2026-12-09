import { useEffect, useMemo, useSyncExternalStore } from "react";
import cardStyles from "../components/Card.module.css";
import { LineBadge } from "../components/LineBadge.tsx";
import { List, ListItem } from "../components/List.tsx";
import { FAILURE_MESSAGES } from "../components/loadFailure.ts";
import { CardSkeleton } from "../components/Skeleton.tsx";
import { ErrorState } from "../components/States.tsx";
import { Link } from "../router/Router.tsx";
import { searchIndexLoader } from "../search/searchIndexLoader.ts";
import { NO_DEPARTURES, StopAreaCard } from "../stop/StopAreaCard.tsx";
import { DirectionTimes } from "../stop/StopBoardView.tsx";
import { useStopAreaFeeds } from "../stop/stopAreaFeeds.ts";
import styles from "./FavouritesSection.module.css";
import { favouritesStore, useFavourites } from "./favouritesStore.ts";
import {
  type DirectionCard,
  type HomeFavourites,
  homeFavourites,
  type StopCard,
  stopAreasToLoad,
} from "./homeFavourites.ts";
import { StorageNotice } from "./StorageNotice.tsx";

/** Favoris de l'accueil. Chargée à la demande, seulement quand au moins un favori existe. */
export default function FavouritesSection() {
  const favourites = useFavourites();
  const indexState = useSyncExternalStore(
    searchIndexLoader.subscribe,
    searchIndexLoader.getState,
    searchIndexLoader.getState,
  );
  useEffect(() => searchIndexLoader.load(), []);
  const index = indexState.status === "ready" ? indexState.index : null;
  const stopAreaIds = useMemo(
    () => stopAreasToLoad(favourites.favourites),
    [favourites.favourites],
  );
  const { now, stopAreas, retry } = useStopAreaFeeds(stopAreaIds, index?.lines ?? null);
  const view = homeFavourites({
    favourites: favourites.favourites,
    index,
    indexFailure: indexState.status === "error" ? indexState.failure : null,
    stopAreas,
  });
  const retryAll = () => {
    searchIndexLoader.load();
    retry();
  };

  return (
    <div className={styles.favourites}>
      <StorageNotice state={favourites} />
      <FavouritesList view={view} now={now} onRetry={retryAll} />
    </div>
  );
}

/** Cartes des favoris, sans chargement : séparées pour être rendues dans les tests. */
export function FavouritesList({
  view,
  now,
  onRetry,
}: {
  view: HomeFavourites;
  now: Date;
  /** Relance tous les chargements en échec. */
  onRetry: () => void;
}) {
  return (
    <>
      {/* Toujours rendue : une zone live qui apparaît n'est pas toujours annoncée. */}
      <p role="status" className="visually-hidden">
        {failureSummary(view)}
      </p>
      {view.directions.length > 0 && (
        <List title="Sens favoris">
          {view.directions.map((card) => (
            <ListItem key={card.key}>
              <DirectionCardView card={card} now={now} onRetry={onRetry} />
            </ListItem>
          ))}
        </List>
      )}
      {view.stops.length > 0 && (
        <List title="Arrêts favoris">
          {view.stops.map((card) => (
            <ListItem key={card.key}>
              <StopCardView card={card} now={now} onRetry={onRetry} />
            </ListItem>
          ))}
        </List>
      )}
      {hasRealtime(view) && (
        <p className={styles.legend}>Les horaires sans icône sont théoriques.</p>
      )}
    </>
  );
}

/** Annonce unique quand tous les favoris ont échoué ; les cartes, elles, restent muettes. */
function failureSummary({ directions, stops }: HomeFavourites): string {
  const cards = [...directions, ...stops];
  if (cards.length === 0 || cards.some((card) => card.status !== "error")) return "";
  const offline = cards.some((card) => card.status === "error" && card.failure === "network");
  return `Vos favoris n'ont pas pu être chargés. ${FAILURE_MESSAGES[offline ? "network" : "server"]}`;
}

function hasRealtime({ directions, stops }: HomeFavourites): boolean {
  return [...directions, ...stops].some(
    (card) => card.status === "ready" && (card.realtime === "live" || card.realtime === "partial"),
  );
}

type CardProps<Card> = { card: Card; now: Date; onRetry: () => void };

function DirectionCardView({ card, now, onRetry }: CardProps<DirectionCard>) {
  const { favourite } = card;
  if (card.status !== "ready") {
    return (
      <CardStatus
        card={card}
        name={`${favourite.stopName}, ${favourite.lineName} vers ${favourite.label}`}
        onRetry={onRetry}
      />
    );
  }
  return (
    <div className={cardStyles.card}>
      <Link to={{ name: "stop", stopAreaId: favourite.stopAreaId }} className={cardStyles.heading}>
        <LineBadge
          shortName={card.line.shortName}
          color={card.line.color}
          textColor={card.line.textColor}
          size="lg"
        />
        <span className={cardStyles.title}>
          <span aria-hidden="true">→ </span>
          <span className="visually-hidden">vers </span>
          {card.label}
        </span>
      </Link>
      <p className={cardStyles.subtitle}>{card.stopName}</p>
      {card.row === null ? (
        <p className={cardStyles.notice}>{NO_DEPARTURES}</p>
      ) : (
        <DirectionTimes row={card.row} now={now} />
      )}
    </div>
  );
}

function StopCardView({ card, now, onRetry }: CardProps<StopCard>) {
  const { favourite } = card;
  if (card.status !== "ready") {
    return <CardStatus card={card} name={favourite.stopName} onRetry={onRetry} />;
  }
  return (
    <StopAreaCard
      stopAreaId={favourite.stopAreaId}
      name={card.stopName}
      commune={card.commune}
      departures={card.departures}
      now={now}
    />
  );
}

/** Favori en attente, en erreur, ou disparu des données : ce dernier se retire d'ici. */
function CardStatus({
  card,
  name,
  onRetry,
}: {
  card: Exclude<DirectionCard | StopCard, { status: "ready" }>;
  name: string;
  onRetry: () => void;
}) {
  return (
    <div className={cardStyles.card}>
      <p className={styles.unavailableName}>{name}</p>
      {card.status === "loading" && <CardSkeleton />}
      {card.status === "error" && (
        <ErrorState failure={card.failure} onRetry={onRetry} announce={false} retryLabel={name} />
      )}
      {card.status === "unavailable" && (
        <div className={styles.unavailable}>
          <p className={cardStyles.notice}>Indisponible : cet arrêt ou ce sens n'existe plus.</p>
          <button
            type="button"
            className={styles.remove}
            onClick={() => favouritesStore.toggle(card.favourite)}
          >
            Retirer
            <span className="visually-hidden"> {name} des favoris</span>
          </button>
        </div>
      )}
    </div>
  );
}
