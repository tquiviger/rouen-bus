import { useEffect, useMemo, useSyncExternalStore } from "react";
import { DepartureRow } from "../components/DepartureRow.tsx";
import { LineBadge } from "../components/LineBadge.tsx";
import { List, ListItem } from "../components/List.tsx";
import { Link } from "../router/Router.tsx";
import { searchIndexLoader } from "../search/searchIndexLoader.ts";
import { DirectionTimes } from "../stop/StopBoardView.tsx";
import { HORIZON_DAYS } from "../stop/stopBoard.ts";
import styles from "./FavouritesSection.module.css";
import { type Favourite, favouritesStore, useFavourites } from "./favouritesStore.ts";
import {
  type DirectionCard,
  type HomeFavourites,
  homeFavourites,
  type StopCard,
  stopAreasToLoad,
} from "./homeFavourites.ts";
import { StorageNotice } from "./StorageNotice.tsx";
import { useFavouriteStopAreas } from "./useFavouriteStopAreas.ts";

const NO_DEPARTURES = `Aucun passage dans les ${HORIZON_DAYS} prochains jours.`;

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
  const { now, stopAreas } = useFavouriteStopAreas(stopAreaIds, index?.lines ?? null);
  const view = homeFavourites({
    favourites: favourites.favourites,
    index,
    indexFailed: indexState.status === "error",
    stopAreas,
  });

  return (
    <div className={styles.favourites}>
      <StorageNotice state={favourites} />
      <FavouritesList view={view} now={now} />
    </div>
  );
}

/** Cartes des favoris, sans chargement : séparées pour être rendues dans les tests. */
export function FavouritesList({ view, now }: { view: HomeFavourites; now: Date }) {
  return (
    <>
      {view.directions.length > 0 && (
        <List title="Sens favoris">
          {view.directions.map((card) => (
            <ListItem key={card.key}>
              <DirectionCardView card={card} now={now} />
            </ListItem>
          ))}
        </List>
      )}
      {view.stops.length > 0 && (
        <List title="Arrêts favoris">
          {view.stops.map((card) => (
            <ListItem key={card.key}>
              <StopCardView card={card} now={now} />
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

function hasRealtime({ directions, stops }: HomeFavourites): boolean {
  return [...directions, ...stops].some(
    (card) => card.status === "ready" && (card.realtime === "live" || card.realtime === "partial"),
  );
}

function DirectionCardView({ card, now }: { card: DirectionCard; now: Date }) {
  const { favourite } = card;
  if (card.status !== "ready") {
    return (
      <CardStatus
        card={card}
        name={`${favourite.stopName}, ${favourite.lineName} vers ${favourite.label}`}
      />
    );
  }
  return (
    <div className={styles.card}>
      <Link to={{ name: "stop", stopAreaId: favourite.stopAreaId }} className={styles.heading}>
        <LineBadge
          shortName={card.line.shortName}
          color={card.line.color}
          textColor={card.line.textColor}
          size="lg"
        />
        <span className={styles.direction}>
          <span aria-hidden="true">→ </span>
          <span className="visually-hidden">vers </span>
          {card.label}
        </span>
      </Link>
      <p className={styles.stop}>{card.stopName}</p>
      {card.row === null ? (
        <p className={styles.notice}>{NO_DEPARTURES}</p>
      ) : (
        <DirectionTimes row={card.row} now={now} />
      )}
    </div>
  );
}

function StopCardView({ card, now }: { card: StopCard; now: Date }) {
  const { favourite } = card;
  if (card.status !== "ready") return <CardStatus card={card} name={favourite.stopName} />;
  return (
    <div className={styles.card}>
      <Link to={{ name: "stop", stopAreaId: favourite.stopAreaId }} className={styles.heading}>
        <span className={styles.stopName}>{card.stopName}</span>
        {card.commune !== null && <span className={styles.commune}>{card.commune}</span>}
      </Link>
      {card.departures.length === 0 ? (
        <p className={styles.notice}>{NO_DEPARTURES}</p>
      ) : (
        <ul className={styles.departures}>
          {card.departures.map((departure) => (
            <li key={`${departure.serviceDate}-${departure.tripId}-${departure.stopSequence}`}>
              <DepartureRow
                line={departure.line}
                terminus={departure.terminus}
                scheduledAt={departure.scheduledAt}
                realtimeAt={departure.realtimeAt}
                cancelled={departure.cancelled}
                now={now}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Favori en attente, en erreur, ou disparu des données : ce dernier se retire d'ici. */
function CardStatus({
  card,
  name,
}: {
  card: { status: "loading" | "error" | "unavailable"; favourite: Favourite };
  name: string;
}) {
  return (
    <div className={styles.card}>
      <p className={styles.unavailableName}>{name}</p>
      {card.status === "loading" && <p className={styles.notice}>Chargement…</p>}
      {card.status === "error" && (
        <p className={styles.notice}>Les horaires n'ont pas pu être chargés.</p>
      )}
      {card.status === "unavailable" && (
        <div className={styles.unavailable}>
          <p className={styles.notice}>Indisponible : cet arrêt ou ce sens n'existe plus.</p>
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
