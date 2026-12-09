import { type LineVehicles, lineVehiclesUrl } from "@rouen-bus/core";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  cacheAge,
  createRealtimePoller,
  documentVisibility,
  type FetchData,
  type ServedRealtime,
  startTicker,
  type Visibility,
} from "../stop/livePolling.ts";
import type { RealtimeSnapshot } from "../stop/realtimeDisplay.ts";
import type { MapFocus } from "./mapFocus.ts";
import {
  type VehicleCollection,
  type VehicleDisplay,
  type VehicleSummary,
  vehicleDisplay,
} from "./vehicleDisplay.ts";

/** Le flux source change toutes les 60 s environ : plus souvent n'apporterait rien (#30). */
export const VEHICLES_INTERVAL_MS = 30_000;

/**
 * Véhicules d'une ligne. Rejette sur une erreur HTTP ou une réponse qui n'est pas celle de la
 * fonction, comme la page HTML que sert `vite preview`.
 */
export async function fetchLineVehicles(
  lineId: string,
  signal: AbortSignal,
  fetchData: FetchData = (url, init) => fetch(url, init),
): Promise<ServedRealtime<LineVehicles>> {
  const response = await fetchData(lineVehiclesUrl(lineId), { signal });
  if (!response.ok) throw new Error(`Véhicules : HTTP ${response.status}`);
  const body = (await response.json()) as Partial<LineVehicles>;
  if (
    typeof body.generated_at !== "number" ||
    typeof body.covered !== "boolean" ||
    !Array.isArray(body.vehicles)
  ) {
    throw new Error("Véhicules : réponse inattendue");
  }
  return { response: body as LineVehicles, ageSeconds: cacheAge(response) };
}

export type VehiclePollingOptions = {
  load: (signal: AbortSignal) => Promise<ServedRealtime<LineVehicles>>;
  visibility: Visibility;
  /** Chaque réponse ou échec, et chaque battement : l'affichage vieillit avec l'heure. */
  onChange: (snapshot: RealtimeSnapshot<LineVehicles>, nowMs: number) => void;
  intervalMs?: number;
  nowMs?: () => number;
};

/**
 * Interroge la fonction tout de suite puis toutes les 30 s, onglet du navigateur visible
 * seulement. Une ligne non couverte n'est demandée qu'une fois. Rend la fonction d'arrêt, qui
 * annule la requête en cours.
 */
export function pollLineVehicles({
  load,
  visibility,
  onChange,
  intervalMs = VEHICLES_INTERVAL_MS,
  nowMs = Date.now,
}: VehiclePollingOptions): () => void {
  let last: RealtimeSnapshot<LineVehicles> = NO_VEHICLES;
  let stopTicker = () => {};
  const poller = createRealtimePoller(
    load,
    (snapshot) => {
      last = snapshot;
      onChange(snapshot, nowMs());
      if (snapshot.response?.covered === false) stopTicker();
    },
    nowMs,
  );
  stopTicker = startTicker(intervalMs, visibility, () => {
    onChange(last, nowMs());
    poller.refresh();
  });
  return () => {
    stopTicker();
    poller.stop();
  };
}

const NO_VEHICLES: RealtimeSnapshot<LineVehicles> = {
  response: null,
  receivedAtMs: null,
  settled: false,
};

/**
 * Véhicules du sens affiché, suivis tant que la carte est montée : l'onglet Carte ne rend son
 * panneau que sélectionné. Un changement de ligne repart de zéro.
 */
export function useLineVehicles(
  lineId: string,
  direction: 0 | 1 | null,
  focus?: MapFocus,
): VehicleDisplay {
  const [live, setLive] = useState({ snapshot: NO_VEHICLES, nowMs: 0 });
  useEffect(() => {
    setLive({ snapshot: NO_VEHICLES, nowMs: 0 });
    return pollLineVehicles({
      load: (signal) => fetchLineVehicles(lineId, signal),
      visibility: documentVisibility,
      onChange: (snapshot, nowMs) => setLive({ snapshot, nowMs }),
    });
  }, [lineId]);
  const shown = useRef<VehicleDisplay | null>(null);
  return useMemo(() => {
    shown.current = keepUnchangedVehicles(
      shown.current,
      vehicleDisplay(live.snapshot, live.nowMs, direction, focus),
    );
    return shown.current;
  }, [live, direction, focus]);
}

/**
 * `next`, avec la collection et le résumé de `previous` s'ils n'ont pas changé : la carte ne
 * renvoie à MapLibre et au panneau que des données qui ont changé, pas une copie à chaque
 * battement.
 */
export function keepUnchangedVehicles(
  previous: VehicleDisplay | null,
  next: VehicleDisplay,
): VehicleDisplay {
  if (previous === null) return next;
  return {
    ...next,
    vehicles: sameFeatures(previous.vehicles, next.vehicles) ? previous.vehicles : next.vehicles,
    summary: sameSummary(previous.summary, next.summary) ? previous.summary : next.summary,
  };
}

function sameSummary(a: VehicleSummary, b: VehicleSummary): boolean {
  return (
    a.status === b.status &&
    a.age === b.age &&
    a.followed?.length === b.followed?.length &&
    (a.followed ?? []).every((sentence, index) => sentence === b.followed?.[index])
  );
}

function sameFeatures(a: VehicleCollection, b: VehicleCollection): boolean {
  return (
    a.features.length === b.features.length &&
    a.features.every((feature, index) => {
      const other = b.features[index];
      return (
        other !== undefined &&
        feature.properties.id === other.properties.id &&
        feature.properties.heading === other.properties.heading &&
        feature.properties.bearing === other.properties.bearing &&
        feature.properties.dimmed === other.properties.dimmed &&
        feature.properties.direction === other.properties.direction &&
        feature.properties.timestamp === other.properties.timestamp &&
        feature.properties.wait === other.properties.wait &&
        feature.geometry.coordinates[0] === other.geometry.coordinates[0] &&
        feature.geometry.coordinates[1] === other.geometry.coordinates[1]
      );
    })
  );
}
