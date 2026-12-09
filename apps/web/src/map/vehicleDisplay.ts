import { feedStatus, type LineVehicles, STALE_AFTER_SECONDS } from "@rouen-bus/core";
import type { RealtimeSnapshot } from "../stop/realtimeDisplay.ts";

export type VehicleFeature = {
  type: "Feature";
  properties: {
    /** vehicle_id du flux. */
    id: string;
    /** false : le flux ne publie pas de cap, le véhicule n'a pas de flèche. */
    heading: boolean;
    /** Cap en degrés, 0 sans cap. */
    bearing: number;
    dimmed: boolean;
  };
  geometry: { type: "Point"; coordinates: readonly [lon: number, lat: number] };
};

export type VehicleCollection = { type: "FeatureCollection"; features: readonly VehicleFeature[] };

/**
 * - `pending` : première réponse attendue.
 * - `shown` : positions à jour.
 * - `dimmed` : flux ancien ou partiel, véhicules estompés.
 * - `removed` : flux indisponible ou fonction injoignable, aucun véhicule.
 * - `uncovered` : l'exploitant ne publie pas de positions (TAE).
 */
export type VehicleState = "pending" | "shown" | "dimmed" | "removed" | "uncovered";

export type VehicleDisplay = {
  state: VehicleState;
  vehicles: VehicleCollection;
  /** Résumé sous la carte, vide quand il n'y a rien à compter. */
  summary: string;
};

const NONE: VehicleCollection = { type: "FeatureCollection", features: [] };

/**
 * Véhicules du sens `direction` à dessiner, à l'instant `nowMs` du client. `direction` null :
 * sens inconnu dans le GTFS, tous les véhicules de la ligne.
 * La réponse vieillit entre deux relevés : une position de plus de 2 min disparaît, et le flux
 * passe à `stale` comme le temps réel d'une zone d'arrêt.
 */
export function vehicleDisplay(
  { response, receivedAtMs, settled }: RealtimeSnapshot<LineVehicles>,
  nowMs: number,
  direction: 0 | 1 | null,
): VehicleDisplay {
  if (response === null || receivedAtMs === null) {
    return { state: settled ? "removed" : "pending", ...empty };
  }
  if (!response.covered) return { state: "uncovered", ...empty };
  const elapsedSeconds = Math.max(0, (nowMs - receivedAtMs) / 1000);
  const status =
    response.feed === null || response.status === "unavailable"
      ? "unavailable"
      : response.status === "stale"
        ? "stale"
        : feedStatus(response.feed, elapsedSeconds);
  if (status === "unavailable") return { state: "removed", ...empty };

  const dimmed = status === "stale";
  const features = response.vehicles
    .filter(
      (vehicle) =>
        (direction === null || vehicle.direction_id === direction) &&
        response.generated_at - vehicle.timestamp + elapsedSeconds <= STALE_AFTER_SECONDS,
    )
    .map(
      (vehicle): VehicleFeature => ({
        type: "Feature",
        properties: {
          id: vehicle.vehicle_id,
          heading: vehicle.bearing !== null,
          bearing: vehicle.bearing ?? 0,
          dimmed,
        },
        geometry: { type: "Point", coordinates: [vehicle.lon, vehicle.lat] },
      }),
    );
  return {
    state: dimmed ? "dimmed" : "shown",
    vehicles: { type: "FeatureCollection", features },
    summary: countSummary(features.length),
  };
}

const empty = { vehicles: NONE, summary: "" } as const;

function countSummary(count: number): string {
  if (count === 0) return "Aucun véhicule signalé dans ce sens pour le moment.";
  return `${count} véhicule${count > 1 ? "s" : ""} en circulation dans ce sens.`;
}
