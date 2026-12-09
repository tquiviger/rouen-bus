import {
  DATA_BASE_URL,
  type Line,
  type LineDetails,
  lineDetailsFile,
  type SearchIndex,
} from "@rouen-bus/core";
import { FailedLoad } from "../components/loadFailure.ts";
import { fetchDataFile } from "../offline/connectivity.ts";
import { type SearchIndexLoader, searchIndexLoader } from "../search/searchIndexLoader.ts";

export type LineData =
  | { status: "ready"; details: LineDetails; linesById: ReadonlyMap<string, Line> }
  | { status: "notFound" };

export type LineDataSources = {
  fetchData: (url: string) => Promise<Response>;
  /** Index de recherche, déjà en mémoire si l'usager vient de la recherche. */
  getIndex: () => Promise<SearchIndex>;
};

const defaultSources: LineDataSources = {
  fetchData: fetchDataFile,
  getIndex: () => indexFromLoader(searchIndexLoader),
};

/** Index du chargeur partagé avec l'écran Recherche : lance son chargement s'il le faut. */
export function indexFromLoader(loader: SearchIndexLoader): Promise<SearchIndex> {
  return new Promise((resolve, reject) => {
    const settle = () => {
      const state = loader.getState();
      if (state.status === "ready") resolve(state.index);
      else if (state.status === "error") reject(new FailedLoad(state.failure));
      else return;
      unsubscribe();
    };
    const unsubscribe = loader.subscribe(settle);
    loader.load();
    settle();
  });
}

/**
 * Fichier de la ligne et lignes du réseau, pour les pastilles des correspondances. Une ligne
 * absente de l'index est introuvable : ne pas se fier au seul 404, que le serveur de dev de Vite
 * remplace par index.html.
 */
export async function loadLineData(
  lineId: string,
  { fetchData, getIndex }: LineDataSources = defaultSources,
): Promise<LineData> {
  const detailsRequest = fetchJson<LineDetails>(fetchData, lineDetailsFile(lineId));
  // Lu seulement si la ligne existe : sinon son échec ne doit pas remonter.
  detailsRequest.catch(() => {});
  const index = await getIndex();
  const linesById = new Map(index.lines.map((line) => [line.id, line]));
  if (!linesById.has(lineId)) return { status: "notFound" };
  const details = await detailsRequest;
  if (!details) return { status: "notFound" };
  return { status: "ready", details, linesById };
}

/** null pour un 404. */
async function fetchJson<T>(
  fetchData: LineDataSources["fetchData"],
  file: string,
): Promise<T | null> {
  const response = await fetchData(`${DATA_BASE_URL}/${file}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${file} : HTTP ${response.status}`);
  return (await response.json()) as T;
}

/** Ne délivre que la réponse de la dernière requête lancée, et plus rien après cancel. */
export function latestOnly<T>() {
  let current = 0;
  return {
    run(request: Promise<T>, onSuccess: (value: T) => void, onError: (error: unknown) => void) {
      const token = ++current;
      request.then(
        (value) => token === current && onSuccess(value),
        (error: unknown) => token === current && onError(error),
      );
    },
    cancel() {
      current++;
    },
  };
}
