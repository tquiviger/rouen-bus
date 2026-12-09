import { DATA_BASE_URL, SEARCH_INDEX_FILE, type SearchIndex } from "@rouen-bus/core";
import { type LoadFailure, loadFailure } from "../components/loadFailure.ts";
import { fetchDataFile } from "../offline/connectivity.ts";
import { createNetworkSearch, type SearchResult } from "./networkSearch.ts";

export type SearchIndexState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; index: SearchIndex; search: (query: string) => SearchResult[] }
  | { status: "error"; failure: LoadFailure };

export type SearchIndexLoader = {
  getState: () => SearchIndexState;
  subscribe: (listener: () => void) => () => void;
  /** Lance le téléchargement, sauf s'il est en cours ou déjà réussi. Relance après un échec. */
  load: () => void;
};

/** Garde l'index préparé en mémoire : un seul téléchargement par session. */
export function createSearchIndexLoader(fetchIndex: () => Promise<SearchIndex>): SearchIndexLoader {
  let state: SearchIndexState = { status: "idle" };
  const listeners = new Set<() => void>();
  const setState = (next: SearchIndexState) => {
    state = next;
    for (const listener of listeners) listener();
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    load: () => {
      if (state.status === "loading" || state.status === "ready") return;
      setState({ status: "loading" });
      fetchIndex().then(
        (index) => setState({ status: "ready", index, search: createNetworkSearch(index) }),
        (error: unknown) => setState({ status: "error", failure: loadFailure(error) }),
      );
    },
  };
}

export async function fetchSearchIndex(): Promise<SearchIndex> {
  const response = await fetchDataFile(`${DATA_BASE_URL}/${SEARCH_INDEX_FILE}`);
  if (!response.ok) throw new Error(`Index de recherche : HTTP ${response.status}`);
  return (await response.json()) as SearchIndex;
}

/** Instance partagée par les écrans : l'index n'est téléchargé et préparé qu'une fois. */
export const searchIndexLoader = createSearchIndexLoader(fetchSearchIndex);
