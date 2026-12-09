import { DATA_BASE_URL, SERVICE_DATES_FILE, type ServiceDates } from "@rouen-bus/core";
import { fetchDataFile } from "../offline/connectivity.ts";

/** Dates de circulation des services. Gardées par l'écran qui les charge, pas pour la session. */
export async function fetchServiceDates(
  fetchData: (url: string) => Promise<Response> = fetchDataFile,
): Promise<ServiceDates> {
  const response = await fetchData(`${DATA_BASE_URL}/${SERVICE_DATES_FILE}`);
  if (!response.ok) throw new Error(`${SERVICE_DATES_FILE} : HTTP ${response.status}`);
  return (await response.json()) as ServiceDates;
}
