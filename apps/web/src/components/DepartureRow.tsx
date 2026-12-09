import { formatWait, wholeMinutes } from "../design/formatWait.ts";
import styles from "./DepartureRow.module.css";
import { LineBadge, type LineBadgeProps } from "./LineBadge.tsx";

export type DepartureRowProps = {
  /** Absente quand la ligne est déjà donnée par le contexte (bloc d'une ligne sur la page arrêt). */
  line?: LineBadgeProps;
  terminus: string;
  scheduledAt: Date;
  /** Absent pour un passage théorique. */
  realtimeAt?: Date;
  now: Date;
};

/** Un passage à une zone d'arrêt : terminus, attente, temps réel et retard. */
export function DepartureRow({ line, terminus, scheduledAt, realtimeAt, now }: DepartureRowProps) {
  const isRealtime = realtimeAt !== undefined;
  const delayMinutes = isRealtime ? wholeMinutes(scheduledAt, realtimeAt) : 0;

  return (
    <div className={styles.row}>
      {line && <LineBadge {...line} />}
      <span className={styles.terminus}>{terminus}</span>
      <span className={styles.time}>
        <span className={isRealtime ? styles.realtime : styles.scheduled}>
          {isRealtime && <RealtimeIcon />}
          {formatWait(realtimeAt ?? scheduledAt, now)}
          <span className="visually-hidden">
            {isRealtime ? " Temps réel" : " Horaire théorique"}
          </span>
        </span>
        {delayMinutes >= 1 && (
          <span className={styles.delay}>
            {`+${delayMinutes} min`}
            <span className="visually-hidden"> de retard</span>
          </span>
        )}
        {delayMinutes <= -1 && (
          <span className={styles.advance}>
            {`−${-delayMinutes} min`}
            <span className="visually-hidden"> d'avance</span>
          </span>
        )}
      </span>
    </div>
  );
}

function RealtimeIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <circle cx="4" cy="12" r="1.75" fill="currentColor" />
      <path
        d="M3 7.5a5.5 5.5 0 0 1 5.5 5.5M3 3a10 10 0 0 1 10 10"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
