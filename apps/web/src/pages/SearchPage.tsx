import {
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { SearchField } from "../components/SearchField.tsx";
import { RowsSkeleton } from "../components/Skeleton.tsx";
import { ErrorState } from "../components/States.tsx";
import { useArrival } from "../router/Router.tsx";
import { nextFocusIndex, resultCountMessage } from "../search/resultsNavigation.ts";
import { RESULT_LINK_ATTRIBUTE, SearchResults } from "../search/SearchResults.tsx";
import { type SearchIndexLoader, searchIndexLoader } from "../search/searchIndexLoader.ts";
import { useDebouncedValue } from "../search/useDebouncedValue.ts";
import styles from "./Page.module.css";
import { Page } from "./Page.tsx";

/** Délai avant d'annoncer le nombre de résultats : une annonce par saisie, pas par frappe. */
const ANNOUNCE_DELAY_MS = 400;

// Survit au démontage de la page : un retour arrière depuis un résultat retrouve la liste.
let lastQuery = "";

/** `loader` : chargeur partagé de l'index, remplacé dans les tests. */
export function SearchPage({
  loader: indexLoader = searchIndexLoader,
}: {
  loader?: SearchIndexLoader;
}) {
  const [query, setQuery] = useState(lastQuery);
  const indexState = useSyncExternalStore(
    indexLoader.subscribe,
    indexLoader.getState,
    indexLoader.getState,
  );
  // Au retour arrière, le focus automatique rouvrirait le clavier sur mobile.
  const autoFocus = useArrival() !== "history";
  const container = useRef<HTMLFormElement>(null);

  useEffect(() => indexLoader.load(), [indexLoader]);

  const results = useMemo(
    () => (indexState.status === "ready" && query.trim() !== "" ? indexState.search(query) : null),
    [indexState, query],
  );

  const status =
    indexState.status === "idle" || indexState.status === "loading"
      ? "Chargement des lignes et des arrêts…"
      : results === null
        ? ""
        : resultCountMessage(results.length);
  const announcedStatus = useDebouncedValue(status, ANNOUNCE_DELAY_MS);

  const changeQuery = (value: string) => {
    lastQuery = value;
    setQuery(value);
  };

  const focusField = () => container.current?.querySelector("input")?.focus();

  const moveFocus = (event: KeyboardEvent<HTMLFormElement>) => {
    const form = container.current;
    if (form === null) return;
    const links = [...form.querySelectorAll<HTMLElement>(`[${RESULT_LINK_ATTRIBUTE}]`)];
    const index = links.indexOf(event.target as HTMLElement);
    const current =
      event.target === form.querySelector("input") ? "field" : index === -1 ? null : index;
    const next = nextFocusIndex(event, current, links.length);
    if (next === null) return;
    event.preventDefault();
    if (next === "field") focusField();
    else links[next]?.focus();
  };

  return (
    <Page title="Recherche">
      <search>
        <form
          ref={container}
          className={styles.page}
          onKeyDown={moveFocus}
          onSubmit={(event) => {
            event.preventDefault();
            container.current?.querySelector<HTMLElement>(`[${RESULT_LINK_ATTRIBUTE}]`)?.click();
          }}
        >
          <SearchField
            label="Ligne ou arrêt"
            value={query}
            onChange={changeQuery}
            autoFocus={autoFocus}
          />
          {/* Toujours rendue : une zone live qui apparaît n'est pas toujours annoncée. */}
          <p role="status" className={styles.loading}>
            {announcedStatus}
          </p>
          {results !== null && <SearchResults results={results} />}
          {(indexState.status === "idle" || indexState.status === "loading") &&
            query.trim() !== "" && <RowsSkeleton rows={5} announce={false} />}
          {indexState.status === "error" && (
            <ErrorState
              failure={indexState.failure}
              onRetry={() => {
                // Le bouton disparaît au rechargement : le focus ne doit pas tomber sur <body>.
                focusField();
                indexLoader.load();
              }}
            />
          )}
        </form>
      </search>
    </Page>
  );
}
