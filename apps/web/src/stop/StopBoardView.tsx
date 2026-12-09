import { useId } from "react";
import { DepartureRow } from "../components/DepartureRow.tsx";
import { LineBadge } from "../components/LineBadge.tsx";
import { List, ListItem } from "../components/List.tsx";
import { Tabs } from "../components/Tabs.tsx";
import { formatWait } from "../design/formatWait.ts";
import styles from "./StopBoardView.module.css";
import {
  type DirectionRow,
  HORIZON_DAYS,
  type LineBlock,
  type SingleDirection,
  type StopBoard,
} from "./stopBoard.ts";
import type { StopView } from "./stopViewPreference.ts";

export type StopBoardViewProps = {
  board: StopBoard;
  now: Date;
  view: StopView;
  onViewChange: (view: StopView) => void;
};

const SINGLE_DIRECTION_NOTES: Record<SingleDirection, string> = {
  startingPoint: "Départ de ligne : l'autre sens a son terminus ici.",
  oneWay: "Desservi dans ce sens seulement.",
};

/** Prochains passages d'une zone d'arrêt : vue « Par ligne » et vue « Par heure ». */
export function StopBoardView({ board, now, view, onViewChange }: StopBoardViewProps) {
  if (board.status === "empty") {
    return (
      <p className={styles.notice}>
        {`Aucun passage prévu à cet arrêt dans les ${HORIZON_DAYS} prochains jours.`}
      </p>
    );
  }

  return (
    <div className={styles.board}>
      {board.status === "serviceEnded" && (
        <p className={styles.notice}>Fin de service à cet arrêt.</p>
      )}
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
                <p className={styles.legend}>Horaires théoriques.</p>
                {board.lines.map((block) => (
                  <LineSection key={block.line.id} block={block} now={now} />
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

function LineSection({ block, now }: { block: LineBlock; now: Date }) {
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
          <li key={String(row.direction)} className={styles.row}>
            <DirectionRowView row={row} now={now} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function DirectionRowView({ row, now }: { row: DirectionRow; now: Date }) {
  const [next] = row.departures;
  return (
    <>
      <p className={styles.direction}>
        <span aria-hidden="true">→ </span>
        <span className="visually-hidden">Vers </span>
        {row.label}
      </p>
      {row.serviceEnded && next ? (
        <p className={styles.ended}>
          {`Fin de service, reprise ${formatWait(next.scheduledAt, now)}`}
        </p>
      ) : (
        <ol className={styles.times}>
          {row.departures.map((departure) => (
            <li
              key={`${departure.serviceDate}-${departure.tripId}-${departure.stopSequence}`}
              className={styles.time}
            >
              <span className={styles.wait}>{formatWait(departure.scheduledAt, now)}</span>
              {departure.terminus !== row.label && (
                <span className={styles.branch}>{departure.terminus}</span>
              )}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
