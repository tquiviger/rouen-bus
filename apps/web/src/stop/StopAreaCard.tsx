import styles from "../components/Card.module.css";
import { DepartureRow } from "../components/DepartureRow.tsx";
import { Link } from "../router/Router.tsx";
import { HORIZON_DAYS, type TimedDeparture } from "./stopBoard.ts";

export const NO_DEPARTURES = `Aucun passage dans les ${HORIZON_DAYS} prochains jours.`;

export type StopAreaCardProps = {
  stopAreaId: string;
  name: string;
  commune: string | null;
  /** Prochains passages toutes lignes confondues, déjà tronqués. */
  departures: readonly TimedDeparture[];
  now: Date;
};

/** Carte d'une zone d'arrêt chargée : son nom mène à la page arrêt, ses passages suivent. */
export function StopAreaCard({ stopAreaId, name, commune, departures, now }: StopAreaCardProps) {
  return (
    <div className={styles.card}>
      <Link to={{ name: "stop", stopAreaId }} className={styles.heading}>
        <span className={styles.title}>{name}</span>
        {commune !== null && <span className={styles.subtitle}>{commune}</span>}
      </Link>
      {departures.length === 0 ? (
        <p className={styles.notice}>{NO_DEPARTURES}</p>
      ) : (
        <ul className={styles.departures}>
          {departures.map((departure) => (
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
