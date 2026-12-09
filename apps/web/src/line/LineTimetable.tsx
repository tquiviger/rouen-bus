import type { LineDetails, ServiceDates } from "@rouen-bus/core";
import {
  memo,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link } from "../router/Router.tsx";
import styles from "./LineTimetable.module.css";
import {
  buildTimetable,
  clampDate,
  defaultTimetableDate,
  delayToNextMinute,
  feedDateRange,
  nextPassageColumns,
  type TimetableColumn,
  type TimetableRow,
} from "./timetable.ts";

/** Défilement horizontal de la grille, gardé par l'écran ligne quand l'onglet se démonte. */
export type TimetableScroll = { key: string; left: number } | null;

export type LineTimetableProps = {
  details: LineDetails;
  directionIndex: number;
  serviceDates: ServiceDates;
  /** Date choisie par l'usager (AAAAMMJJ), null pour la date de service en cours. */
  date: string | null;
  onDateChange: (date: string) => void;
  scrollMemory: RefObject<TimetableScroll>;
  clock?: (() => Date) | undefined;
};

const systemClock = () => new Date();

const longDate = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** AAAAMMJJ vers la valeur d'un champ date (AAAA-MM-JJ), et inversement. */
const toInputValue = (date: string) => `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`;
const fromInputValue = (value: string) => value.replaceAll("-", "");

/** Heure courante, mise à jour au début de chaque minute. */
function useMinuteClock(clock: () => Date): Date {
  const clockRef = useRef(clock);
  clockRef.current = clock;
  const [now, setNow] = useState(clock);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(() => {
        setNow(clockRef.current());
        schedule();
      }, delayToNextMinute(clockRef.current()));
    };
    schedule();
    return () => clearTimeout(timer);
  }, []);
  return now;
}

/** Onglet « Horaires » : sélecteur de date et grille du sens affiché. */
export function LineTimetable({
  details,
  directionIndex,
  serviceDates,
  date,
  onDateChange,
  scrollMemory,
  clock = systemClock,
}: LineTimetableProps) {
  const now = useMinuteClock(clock);
  const shownDate = useMemo(
    () => date ?? defaultTimetableDate(details, serviceDates, now),
    [date, details, serviceDates, now],
  );
  const timetable = useMemo(
    () => buildTimetable(details, directionIndex, serviceDates, shownDate),
    [details, directionIndex, serviceDates, shownDate],
  );
  const next = useMemo(() => nextPassageColumns(timetable, now), [timetable, now]);
  const range = useMemo(() => feedDateRange(serviceDates), [serviceDates]);
  const dateInputId = useId();
  const captionId = useId();
  const scroller = useRef<HTMLElement>(null);
  const scrollKey = `${directionIndex}-${shownDate}`;

  // Au retour sur l'onglet, reprend là où l'usager avait laissé la grille. Sinon, amène en vue
  // le prochain passage du premier arrêt qui en a un. Pas au recalcul de chaque minute.
  // biome-ignore lint/correctness/useExhaustiveDependencies: scrollKey suit timetable.
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const saved = scrollMemory.current;
    if (saved?.key === scrollKey) {
      element.scrollLeft = saved.left;
      return;
    }
    const cell = element.querySelector<HTMLElement>("td[data-next]");
    const stopColumn = element.querySelector<HTMLElement>("tbody th")?.offsetWidth ?? 0;
    element.scrollLeft = cell ? cell.offsetLeft - stopColumn : 0;
  }, [timetable]);

  const dayLabel = longDate.format(
    Date.UTC(
      Number(shownDate.slice(0, 4)),
      Number(shownDate.slice(4, 6)) - 1,
      Number(shownDate.slice(6)),
    ),
  );
  const direction = details.directions[directionIndex];

  return (
    <div className={styles.timetable}>
      <div className={styles.dateField}>
        <label htmlFor={dateInputId} className={styles.dateLabel}>
          Date
        </label>
        <input
          id={dateInputId}
          type="date"
          className={styles.dateInput}
          value={toInputValue(shownDate)}
          min={range ? toInputValue(range.min) : undefined}
          max={range ? toInputValue(range.max) : undefined}
          onChange={(event) => {
            const value = event.target.value;
            if (value) onDateChange(clampDate(fromInputValue(value), range));
          }}
        />
      </div>

      {timetable.columns.length === 0 ? (
        <p className={styles.empty}>{`Aucun trajet dans ce sens le ${dayLabel}.`}</p>
      ) : (
        <>
          {timetable.termini.length > 0 && (
            <ul className={styles.legend} aria-label="Terminus">
              {timetable.termini.map((terminus) => (
                <li key={terminus.name}>
                  {terminus.letter && <span className={styles.letter}>{terminus.letter}</span>}
                  {terminus.letter ? ` ${terminus.name}` : terminus.name}
                </li>
              ))}
            </ul>
          )}
          <section
            ref={scroller}
            className={styles.scroller}
            aria-labelledby={captionId}
            // biome-ignore lint/a11y/noNoninteractiveTabindex: zone défilante, parcourue au clavier faute de cellule interactive.
            tabIndex={0}
            onScroll={(event) => {
              scrollMemory.current = { key: scrollKey, left: event.currentTarget.scrollLeft };
            }}
          >
            <table className={styles.grid}>
              <caption id={captionId} className="visually-hidden">
                {`Horaires vers ${direction?.label ?? ""}, ${dayLabel}. Pour les prochains passages d'un arrêt, ouvrez sa page.`}
              </caption>
              <TimetableHead columns={timetable.columns} />
              <tbody>
                {timetable.rows.map((row, index) => (
                  <TimetableRowView key={row.rank} row={row} nextColumn={next[index] ?? null} />
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}

/** En-têtes des trajets : ne changent qu'avec la grille. */
const TimetableHead = memo(function TimetableHead({
  columns,
}: {
  columns: readonly TimetableColumn[];
}) {
  return (
    <thead>
      <tr>
        <th scope="col" className={styles.corner}>
          Arrêt
        </th>
        {columns.map((column, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: les colonnes ne bougent qu'avec la grille entière.
          <th key={index} scope="col" className={styles.trip}>
            <span aria-hidden="true">
              <span className={styles.hour}>{column.hour}</span>
              <span className={styles.letter}>{column.terminus.letter}</span>
            </span>
            <span className="visually-hidden">
              {`Trajet ${index + 1} vers ${column.terminus.name}`}
            </span>
          </th>
        ))}
      </tr>
    </thead>
  );
});

/**
 * Un arrêt de la grille. Mémoïsé : au rafraîchissement de chaque minute, seuls les arrêts dont
 * le prochain passage change sont rendus à nouveau.
 */
const TimetableRowView = memo(function TimetableRowView({
  row,
  nextColumn,
}: {
  row: TimetableRow;
  nextColumn: number | null;
}) {
  return (
    <tr>
      <th scope="row" className={styles.stop}>
        <Link to={{ name: "stop", stopAreaId: row.stopAreaId }} className={styles.stopLink}>
          {row.name}
        </Link>
      </th>
      {row.cells.map((cell, column) => {
        const isNext = nextColumn === column;
        return (
          <td
            // biome-ignore lint/suspicious/noArrayIndexKey: les colonnes ne bougent qu'avec la grille entière.
            key={column}
            className={styles.cell}
            data-next={isNext || undefined}
          >
            {cell ? (
              <>
                {cell.label}
                {isNext && <span className="visually-hidden"> prochain passage</span>}
              </>
            ) : (
              <>
                <span aria-hidden="true">·</span>
                <span className="visually-hidden">non desservi</span>
              </>
            )}
          </td>
        );
      })}
    </tr>
  );
});
