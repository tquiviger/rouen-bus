import { LineBadge } from "../components/LineBadge.tsx";
import { List, ListItem } from "../components/List.tsx";
import { Link } from "../router/Router.tsx";
import type { SearchResult } from "./networkSearch.ts";
import { MAX_SHOWN_RESULTS } from "./resultsNavigation.ts";
import styles from "./SearchResults.module.css";

/** Attribut posé sur chaque lien de résultat, pour la navigation aux flèches. */
export const RESULT_LINK_ATTRIBUTE = "data-search-result";

/** Liste de liens. Le nombre de résultats est annoncé par l'écran, pas ici. */
export function SearchResults({ results }: { results: readonly SearchResult[] }) {
  if (results.length === 0) return null;
  return (
    <List>
      {results.slice(0, MAX_SHOWN_RESULTS).map((result) => (
        <ListItem key={result.kind === "line" ? `ligne-${result.line.id}` : result.stopArea.id}>
          <ResultLink result={result} />
        </ListItem>
      ))}
    </List>
  );
}

function ResultLink({ result }: { result: SearchResult }) {
  const linkProps = { className: styles.link, [RESULT_LINK_ATTRIBUTE]: "" };
  if (result.kind === "line") {
    const { line } = result;
    return (
      <Link to={{ name: "line", lineId: line.id }} {...linkProps}>
        <LineBadge shortName={line.shortName} color={line.color} textColor={line.textColor} />
        <span className={styles.lineName}>{line.longName}</span>
      </Link>
    );
  }
  const { stopArea, lines } = result;
  return (
    <Link to={{ name: "stop", stopAreaId: stopArea.id }} {...linkProps}>
      <span className={styles.stopText}>
        <span className={styles.stopName}>{stopArea.name}</span>
        {stopArea.commune !== null && (
          <span className={styles.commune}>
            <span className="visually-hidden">, </span>
            {stopArea.commune}
          </span>
        )}
      </span>
      <span className={styles.badges}>
        {lines.map((line) => (
          <LineBadge
            key={line.id}
            shortName={line.shortName}
            color={line.color}
            textColor={line.textColor}
          />
        ))}
      </span>
    </Link>
  );
}
