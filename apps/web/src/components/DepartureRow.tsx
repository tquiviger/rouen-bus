import { formatWait, wholeMinutes } from "../design/formatWait.ts";
import styles from "./DepartureRow.module.css";
import { LineBadge, type LineBadgeProps } from "./LineBadge.tsx";

export type DepartureRowProps = {
  /** Absente quand la ligne est déjà donnée par le contexte (bloc d'une ligne sur la page arrêt). */
  line?: LineBadgeProps;
  terminus: string;
  scheduledAt: Date;
  /** Absent ou null pour un passage théorique. */
  realtimeAt?: Date | null;
  /** Trajet supprimé ou quai non desservi : l'horaire est barré. */
  cancelled?: boolean;
  now: Date;
};

/** Un passage à une zone d'arrêt : terminus, attente, temps réel et retard. */
export function DepartureRow({
  line,
  terminus,
  scheduledAt,
  realtimeAt,
  cancelled = false,
  now,
}: DepartureRowProps) {
  const isRealtime = realtimeAt != null;

  return (
    <div className={styles.row}>
      {line && <LineBadge {...line} />}
      <span className={styles.terminus}>{terminus}</span>
      <span className={styles.time}>
        {cancelled ? (
          <Cancelled at={scheduledAt} now={now} className={styles.cancelled} />
        ) : (
          <DepartureWait isRealtime={isRealtime} at={realtimeAt ?? scheduledAt} now={now} />
        )}
        {isRealtime && !cancelled && <Delay scheduledAt={scheduledAt} realtimeAt={realtimeAt} />}
      </span>
    </div>
  );
}

function DepartureWait({ isRealtime, at, now }: { isRealtime: boolean; at: Date; now: Date }) {
  return (
    <span className={isRealtime ? styles.realtime : styles.scheduled}>
      {isRealtime && <RealtimeIcon />}
      {formatWait(at, now)}
      <span className="visually-hidden">{isRealtime ? " Temps réel" : " Horaire théorique"}</span>
    </span>
  );
}

/** Horaire barré suivi de « supprimé » : la mention ne repose pas sur le seul barré. */
export function Cancelled({
  at,
  now,
  className,
}: {
  at: Date;
  now: Date;
  className: string | undefined;
}) {
  return (
    <span className={className}>
      <s>{formatWait(at, now)}</s> supprimé
    </span>
  );
}

/** Retard ou avance d'au moins une minute, en minutes entières. Rien en dessous. */
export function Delay({ scheduledAt, realtimeAt }: { scheduledAt: Date; realtimeAt: Date }) {
  const minutes = wholeMinutes(scheduledAt, realtimeAt);
  if (minutes >= 1) {
    return (
      <span className={styles.delay}>
        {`+${minutes} min`}
        <span className="visually-hidden"> de retard</span>
      </span>
    );
  }
  if (minutes <= -1) {
    return (
      <span className={styles.advance}>
        {`−${-minutes} min`}
        <span className="visually-hidden"> d'avance</span>
      </span>
    );
  }
  return null;
}

/** Icône du temps réel, toujours accompagnée de sa couleur. */
export function RealtimeIcon() {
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
