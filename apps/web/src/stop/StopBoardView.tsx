import type { Line } from "@rouen-bus/core";
import { type ReactNode, useId } from "react";
import { Cancelled, Delay, DepartureRow, RealtimeIcon } from "../components/DepartureRow.tsx";
import { LineBadge } from "../components/LineBadge.tsx";
import { List, ListItem } from "../components/List.tsx";
import { EmptyState } from "../components/States.tsx";
import { Tabs } from "../components/Tabs.tsx";
import { formatWait } from "../design/formatWait.ts";
import type { FocusDeparture } from "../map/mapFocus.ts";
import type { RealtimeDisplayStatus } from "./realtimeDisplay.ts";
import styles from "./StopBoardView.module.css";
import {
  type DirectionRow,
  departureTime,
  HORIZON_DAYS,
  type LineBlock,
  type SingleDirection,
  type StopBoard,
  type UpcomingDeparture,
} from "./stopBoard.ts";
import type { StopView } from "./stopViewPreference.ts";

export type StopBoardViewProps = {
  board: StopBoard;
  now: Date;
  view: StopView;
  /** État du temps réel, annoncé au-dessus des deux vues. */
  realtime: RealtimeDisplayStatus;
  onViewChange: (view: StopView) => void;
  /** Contrôle ajouté à chaque sens de la vue « Par ligne » (étoile des favoris). */
  rowAction?: (line: Line, row: DirectionRow) => ReactNode;
  /** Carte d'un sens, ouverte sous sa rangée par son libellé. Sans elle, le libellé reste un texte. */
  directionMap?: DirectionMap;
};

/** Sens d'une ligne, désigné sans dépendre des passages : il survit à leurs rafraîchissements. */
export type DirectionKey = { lineId: string; direction: 0 | 1 | null };

export type DirectionMap = {
  /** Seul sens dont la carte est ouverte sur la page. */
  open: DirectionKey | null;
  onToggle: (key: DirectionKey) => void;
  /** `departures` : ceux de la rangée, avec l'attente qu'elle affiche à cet instant. */
  render: (line: Line, row: DirectionRow, departures: readonly FocusDeparture[]) => ReactNode;
};

/** Attente d'un passage telle que la rangée l'affiche. Un passage supprimé garde son horaire. */
function departureWait(departure: UpcomingDeparture, now: Date): string {
  return formatWait(departure.cancelled ? departure.scheduledAt : departureTime(departure), now);
}

/** Passages d'une rangée pour la carte de son sens : la carte n'en recalcule pas l'attente. */
function mapDepartures(row: DirectionRow, now: Date): FocusDeparture[] {
  return row.departures.map((departure) => ({
    tripId: departure.tripId,
    serviceDate: departure.serviceDate,
    wait: departureWait(departure, now),
    kind: departure.cancelled
      ? "cancelled"
      : departure.realtimeAt === null
        ? "theoretical"
        : "realtime",
  }));
}

const sameDirection = (a: DirectionKey | null, b: DirectionKey): boolean =>
  a?.lineId === b.lineId && a.direction === b.direction;

/** Sens ouvert après un appui sur `key` : le même se referme, un autre remplace l'ouvert. */
export function toggleDirection(open: DirectionKey | null, key: DirectionKey): DirectionKey | null {
  return sameDirection(open, key) ? null : key;
}

/** Le sens a une rangée dans la vue « Par ligne ». */
export function isShown(board: StopBoard, key: DirectionKey): boolean {
  return board.lines.some(
    (block) =>
      block.line.id === key.lineId && block.rows.some((row) => row.direction === key.direction),
  );
}

const THEORETICAL_ONLY = "Horaires théoriques.";
const MIXED = "Les horaires sans icône sont théoriques.";

const SINGLE_DIRECTION_NOTES: Record<SingleDirection, string> = {
  startingPoint: "Départ de ligne : l'autre sens a son terminus ici.",
  oneWay: "Desservi dans ce sens seulement.",
};

/** Prochains passages d'une zone d'arrêt : vue « Par ligne » et vue « Par heure ». */
export function StopBoardView({
  board,
  now,
  view,
  realtime,
  onViewChange,
  rowAction,
  directionMap,
}: StopBoardViewProps) {
  if (board.status === "empty") {
    return (
      <EmptyState>
        {`Aucun passage prévu à cet arrêt dans les ${HORIZON_DAYS} prochains jours.`}
      </EmptyState>
    );
  }

  return (
    <div className={styles.board}>
      {board.status === "serviceEnded" && (
        <p className={styles.notice}>Fin de service à cet arrêt.</p>
      )}
      <RealtimeLegend status={realtime} />
      <Tabs
        label="Affichage des passages"
        selectedId={view}
        onSelect={(id) => onViewChange(id === "hour" ? "hour" : "line")}
        tabs={[
          {
            id: "line",
            label: "Par ligne",
            panel: (
              <div className={styles.lines}>
                {board.lines.map((block) => (
                  <LineSection
                    key={block.line.id}
                    block={block}
                    now={now}
                    rowAction={rowAction}
                    directionMap={directionMap}
                  />
                ))}
              </div>
            ),
          },
          {
            id: "hour",
            label: "Par heure",
            panel: (
              <List title="Prochains passages">
                {board.byTime.map((departure) => (
                  <ListItem
                    key={`${departure.serviceDate}-${departure.tripId}-${departure.stopSequence}`}
                  >
                    <DepartureRow
                      line={departure.line}
                      terminus={departure.terminus}
                      scheduledAt={departure.scheduledAt}
                      realtimeAt={departure.realtimeAt}
                      cancelled={departure.cancelled}
                      now={now}
                    />
                  </ListItem>
                ))}
              </List>
            ),
          },
        ]}
      />
    </div>
  );
}

function LineSection({
  block,
  now,
  rowAction,
  directionMap,
}: {
  block: LineBlock;
  now: Date;
  rowAction: StopBoardViewProps["rowAction"];
  directionMap: DirectionMap | undefined;
}) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={styles.line}>
      <h2 id={titleId} className={styles.lineTitle}>
        <LineBadge
          shortName={block.line.shortName}
          color={block.line.color}
          textColor={block.line.textColor}
          size="lg"
        />
      </h2>
      {block.singleDirection !== null && (
        <p className={styles.note}>{SINGLE_DIRECTION_NOTES[block.singleDirection]}</p>
      )}
      <ul className={styles.rows}>
        {block.rows.map((row) => (
          <DirectionItem
            key={String(row.direction)}
            line={block.line}
            row={row}
            now={now}
            rowAction={rowAction}
            directionMap={directionMap}
          />
        ))}
      </ul>
    </section>
  );
}

/** Rangée d'un sens, et sa carte quand elle est ouverte : elle suit la rangée et part avec elle. */
function DirectionItem({
  line,
  row,
  now,
  rowAction,
  directionMap,
}: {
  line: Line;
  row: DirectionRow;
  now: Date;
  rowAction: StopBoardViewProps["rowAction"];
  directionMap: DirectionMap | undefined;
}) {
  const mapId = useId();
  const key: DirectionKey = { lineId: line.id, direction: row.direction };
  const open = directionMap !== undefined && sameDirection(directionMap.open, key);
  const label = (
    <>
      <span aria-hidden="true">→ </span>
      <span className="visually-hidden">Vers </span>
      {row.label}
    </>
  );
  return (
    <li className={styles.row}>
      {directionMap ? (
        // aria-controls vise une région absente tant que la carte est fermée : admis avec
        // aria-expanded à false.
        <button
          type="button"
          aria-expanded={open}
          aria-controls={mapId}
          className={`${styles.direction} ${styles.disclosure}`}
          onClick={() => directionMap.onToggle(key)}
        >
          <span>{label}</span>
          <span className={styles.chevron} aria-hidden="true" />
        </button>
      ) : (
        <p className={styles.direction}>{label}</p>
      )}
      <DirectionTimes row={row} now={now} />
      {rowAction?.(line, row)}
      {open && (
        <div id={mapId} className={styles.map}>
          {directionMap.render(line, row, mapDepartures(row, now))}
        </div>
      )}
    </li>
  );
}

/** Prochains passages d'un sens, ou sa fin de service avec l'heure de reprise. */
export function DirectionTimes({ row, now }: { row: DirectionRow; now: Date }) {
  const [next] = row.departures;
  return row.serviceEnded && next ? (
    <p className={styles.ended}>{`Fin de service, reprise ${formatWait(next.scheduledAt, now)}`}</p>
  ) : (
    <ol className={styles.times}>
      {row.departures.map((departure) => (
        <li
          key={`${departure.serviceDate}-${departure.tripId}-${departure.stopSequence}`}
          className={styles.time}
        >
          {departure.cancelled ? (
            <Cancelled at={departure.scheduledAt} now={now} className={styles.cancelled} />
          ) : departure.realtimeAt === null ? (
            <span className={styles.wait}>{departureWait(departure, now)}</span>
          ) : (
            <>
              <span className={styles.realtimeWait}>
                <RealtimeIcon />
                {departureWait(departure, now)}
                <span className="visually-hidden"> Temps réel</span>
              </span>
              <Delay scheduledAt={departure.scheduledAt} realtimeAt={departure.realtimeAt} />
            </>
          )}
          {departure.terminus !== row.label && (
            <span className={styles.branch}>{departure.terminus}</span>
          )}
        </li>
      ))}
    </ol>
  );
}

/**
 * Mention de l'état du temps réel. Région `status` : elle n'est relue qu'au changement d'état,
 * pas à chaque rafraîchissement des passages.
 */
function RealtimeLegend({ status }: { status: RealtimeDisplayStatus }) {
  return (
    <p className={styles.legend} role="status">
      {status === "live" && (
        <>
          <span className={styles.legendRealtime}>
            <RealtimeIcon />
            Temps réel.
          </span>{" "}
          {MIXED}
        </>
      )}
      {status === "partial" && `Temps réel partiel. ${MIXED}`}
      {status === "unavailable" && `Temps réel indisponible pour le moment. ${THEORETICAL_ONLY}`}
      {(status === "pending" || status === "offline") && THEORETICAL_ONLY}
    </p>
  );
}
