import type { ReactNode } from "react";
import styles from "../components/Card.module.css";
import { DepartureRow } from "../components/DepartureRow.tsx";
import { Link } from "../router/Router.tsx";
import { HORIZON_DAYS, type TimedDeparture } from "./stopBoard.ts";

export const NO_DEPARTURES = `Aucun passage dans les ${HORIZON_DAYS} prochains jours.`;

export type StopAreaHeadingProps = {
  stopAreaId: string;
  name: string;
  commune: string | null;
  /** Déjà formatée (« 240 m ») ; lue avec le nom et la commune, dans le lien. */
  distance?: string;
};

export type StopAreaCardProps = StopAreaHeadingProps & {
  /** Prochains passages toutes lignes confondues, déjà tronqués. */
  departures: readonly TimedDeparture[];
  now: Date;
};

/** Carte d'une zone d'arrêt chargée : son nom mène à la page arrêt, ses passages suivent. */
export function StopAreaCard({ departures, now, ...heading }: StopAreaCardProps) {
  return (
    <StopAreaCardFrame {...heading}>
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
    </StopAreaCardFrame>
  );
}

/** Cadre et en-tête de la carte, pour une zone dont les passages ne sont pas encore là. */
export function StopAreaCardFrame({
  stopAreaId,
  name,
  commune,
  distance,
  children,
}: StopAreaHeadingProps & { children: ReactNode }) {
  return (
    <div className={styles.card}>
      <Link to={{ name: "stop", stopAreaId }} className={styles.heading}>
        <span className={styles.title}>{name}</span>
        {commune !== null && (
          <span className={styles.subtitle}>
            <span className="visually-hidden">, </span>
            {commune}
          </span>
        )}
        {distance !== undefined && (
          <span className={styles.distance}>
            <span className="visually-hidden">, à </span>
            {distance}
          </span>
        )}
      </Link>
      {children}
    </div>
  );
}
