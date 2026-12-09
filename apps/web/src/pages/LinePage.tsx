import type { Line, LineDetails } from "@rouen-bus/core";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { LineBadge } from "../components/LineBadge.tsx";
import { DirectionBox } from "../line/DirectionBox.tsx";
import { LineStopList } from "../line/LineStopList.tsx";
import { type LineData, latestOnly, loadLineData } from "../line/lineData.ts";
import { directionEnds, nextDirection, stopRows } from "../line/lineStops.ts";
import { Link } from "../router/Router.tsx";
import lineStyles from "./LinePage.module.css";
import styles from "./Page.module.css";
import { Page } from "./Page.tsx";
import { PageLoading } from "./PageLoading.tsx";

type PageState = LineData | { status: "loading" } | { status: "error" };

/** Écran d'une ligne : parcours de chaque sens. La grille horaire arrive avec #22. */
export default function LinePage({ lineId }: { lineId: string }) {
  const [state, setState] = useState<PageState>({ status: "loading" });
  // Une réponse arrivée après un nouvel essai ou un changement de ligne est ignorée.
  const [requests] = useState(() => latestOnly<LineData>());

  const load = useCallback(() => {
    setState({ status: "loading" });
    requests.run(loadLineData(lineId), setState, () => setState({ status: "error" }));
  }, [lineId, requests]);

  useEffect(() => {
    load();
    return requests.cancel;
  }, [load, requests]);

  switch (state.status) {
    case "loading":
      return <PageLoading />;
    case "error":
      return (
        <Page title="Ligne">
          <div role="alert" className={styles.error}>
            <p>Impossible de charger la ligne. Vérifiez votre connexion.</p>
            <button type="button" className={styles.retry} onClick={load}>
              Réessayer
            </button>
          </div>
        </Page>
      );
    case "notFound":
      return (
        <Page title="Ligne introuvable">
          <p>
            Cette ligne n'existe pas ou plus.{" "}
            <Link to={{ name: "search" }} className={styles.link}>
              Rechercher une ligne
            </Link>
          </p>
        </Page>
      );
    case "ready":
      return <LineView details={state.details} linesById={state.linesById} />;
  }
}

export type LineViewProps = {
  details: LineDetails;
  linesById: ReadonlyMap<string, Line>;
};

/** Ligne chargée : en-tête, sens affiché et ses arrêts. */
export function LineView({ details, linesById }: LineViewProps) {
  const [directionIndex, setDirectionIndex] = useState(0);
  const stopsTitleId = useId();
  const { line } = details;
  const rows = useMemo(
    () => stopRows(details, directionIndex, linesById),
    [details, directionIndex, linesById],
  );
  const next = nextDirection(details, directionIndex);
  const { from, to } = directionEnds(details, directionIndex);

  return (
    <Page
      title={
        <span className={lineStyles.title}>
          <LineBadge
            shortName={line.shortName}
            color={line.color}
            textColor={line.textColor}
            size="lg"
          />
          <span>{line.longName}</span>
        </span>
      }
    >
      <DirectionBox
        from={from}
        to={to}
        onSwap={next === null ? undefined : () => setDirectionIndex(next)}
      />
      <section aria-labelledby={stopsTitleId}>
        <h2 id={stopsTitleId} className={lineStyles.sectionTitle}>
          Arrêts
        </h2>
        <LineStopList rows={rows} color={line.color} />
      </section>
    </Page>
  );
}
