import { type CSSProperties, useId } from "react";
import { LineBadge } from "../components/LineBadge.tsx";
import { SkipLink } from "../components/SkipLink.tsx";
import { Link } from "../router/Router.tsx";
import styles from "./LineStopList.module.css";
import type { StopRow } from "./lineStops.ts";

export type LineStopListProps = {
  rows: readonly StopRow[];
  /** route_color brut : le tracé ne porte pas de texte, il n'a pas besoin de la correction. */
  color: string;
};

/** Arrêts d'un sens le long du tracé de la ligne, avec leurs correspondances. */
export function LineStopList({ rows, color }: LineStopListProps) {
  // Chaque arrêt et chaque correspondance est un lien : une centaine de tabulations sur le Métro.
  const endId = useId();
  return (
    <>
      <SkipLink targetId={endId}>Passer la liste des arrêts</SkipLink>
      <StopRows rows={rows} color={color} />
      <p id={endId} tabIndex={-1} className="visually-hidden">
        Fin de la liste des arrêts
      </p>
    </>
  );
}

function StopRows({ rows, color }: LineStopListProps) {
  return (
    <ol className={styles.list} style={{ "--line-color": color } as CSSProperties}>
      {rows.map((row, index) => (
        <li
          key={row.rank}
          className={styles.row}
          data-section={row.sectionLabel !== null || undefined}
        >
          <span
            className={styles.trace}
            aria-hidden="true"
            data-before={(index > 0 && row.linkedToPrevious) || undefined}
            data-after={rows[index + 1]?.linkedToPrevious || undefined}
            data-terminus={row.isTerminus || undefined}
          />
          {row.sectionLabel !== null && <p className={styles.section}>{row.sectionLabel}</p>}
          <Link to={{ name: "stop", stopAreaId: row.stopAreaId }} className={styles.stop}>
            <span className={styles.name}>{row.name}</span>
            {row.commune !== null && (
              <span className={styles.commune}>
                <span className="visually-hidden">, </span>
                {row.commune}
              </span>
            )}
          </Link>
          {row.connections.length > 0 && (
            <ul className={styles.connections} aria-label={`Correspondances à ${row.name}`}>
              {row.connections.map((line) => (
                <li key={line.id}>
                  <Link to={{ name: "line", lineId: line.id }} className={styles.connection}>
                    <LineBadge
                      shortName={line.shortName}
                      color={line.color}
                      textColor={line.textColor}
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}
