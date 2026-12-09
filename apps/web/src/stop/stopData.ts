import {
  DATA_BASE_URL,
  SERVICE_DATES_FILE,
  type ServiceDates,
  type StopDepartures,
  stopDeparturesFile,
} from "@rouen-bus/core";
import { fetchDataFile } from "../offline/connectivity.ts";

/** Fichier de départs absent : l'identifiant d'URL ne correspond à aucune zone d'arrêt. */
export class StopNotFoundError extends Error {}

type FetchData = (url: string) => Promise<Response>;

/** null pour un 404, que seul l'appelant sait interpréter. */
async function fetchJson<T>(fetchData: FetchData, file: string): Promise<T | null> {
  const response = await fetchData(`${DATA_BASE_URL}/${file}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${file} : HTTP ${response.status}`);
  return (await response.json()) as T;
}

export type StopData = { departures: StopDepartures; serviceDates: ServiceDates };

/**
 * Départs de la zone d'arrêt et dates des services, relus à chaque appel : une page ouverte
 * après le rafraîchissement quotidien des données ne mélange pas deux versions du GTFS.
 */
export async function loadStopData(
  stopAreaId: string,
  fetchData: FetchData = fetchDataFile,
): Promise<StopData> {
  const departuresFile = stopDeparturesFile(stopAreaId);
  const [departures, serviceDates] = await Promise.all([
    fetchJson<StopDepartures>(fetchData, departuresFile),
    fetchJson<ServiceDates>(fetchData, SERVICE_DATES_FILE),
  ]);
  if (departures === null) throw new StopNotFoundError(departuresFile);
  if (serviceDates === null) throw new Error(`${SERVICE_DATES_FILE} : HTTP 404`);
  return { departures, serviceDates };
}
