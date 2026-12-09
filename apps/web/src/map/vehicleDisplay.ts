import { feedStatus, type LineVehicles, STALE_AFTER_SECONDS } from "@rouen-bus/core";
import type { RealtimeSnapshot } from "../stop/realtimeDisplay.ts";
import type { MapFocus } from "./mapFocus.ts";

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
    /** direction_id du trajet : la bulle en tire le terminus. */
    direction: 0 | 1;
    /** Heure du relevé de la position, en secondes POSIX sur l'horloge du serveur. */
    timestamp: number;
    /**
     * Horloge du client moins celle du serveur, en ms, pour la réponse qui a apporté la position.
     * Varie de quelques centaines de ms d'une réponse à l'autre avec le réseau : jamais comparé.
     */
    clockOffsetMs: number;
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

/**
 * Résumé sous la carte. `status` est lu par les lecteurs d'écran à chaque changement : il ne
 * change qu'avec l'état ou le nombre de véhicules. `age` vieillit à chaque battement, sans
 * annonce.
 */
export type VehicleSummary = { status: string; age: string };

export type VehicleDisplay = {
  state: VehicleState;
  vehicles: VehicleCollection;
  summary: VehicleSummary;
};

const NONE: VehicleCollection = { type: "FeatureCollection", features: [] };

/**
 * Véhicules du sens `direction` à dessiner, à l'instant `nowMs` du client. `direction` null :
 * sens inconnu dans le GTFS, tous les véhicules de la ligne.
 * La réponse vieillit entre deux relevés : une position de plus de 2 min disparaît, et le flux
 * passe à `stale` comme le temps réel d'une zone d'arrêt.
 * Avec une mise au point, le résumé ne dit que l'état des positions, sans compter les véhicules.
 */
export function vehicleDisplay(
  snapshot: RealtimeSnapshot<LineVehicles>,
  nowMs: number,
  direction: 0 | 1 | null,
  focus?: MapFocus,
): VehicleDisplay {
  const display = lineVehicleDisplay(snapshot, nowMs, direction);
  if (!focus) return display;
  // La mise au point ne porte pas encore les passages : aucun véhicule n'est suivi.
  return { state: display.state, vehicles: NONE, summary: focusSummary(display.state) };
}

function focusSummary(state: VehicleState): VehicleSummary {
  switch (state) {
    case "removed":
      return REMOVED.summary;
    case "uncovered":
      return UNCOVERED_FOCUS_SUMMARY;
    default:
      return NO_SUMMARY;
  }
}

function lineVehicleDisplay(
  { response, receivedAtMs, settled }: RealtimeSnapshot<LineVehicles>,
  nowMs: number,
  direction: 0 | 1 | null,
): VehicleDisplay {
  if (response === null || receivedAtMs === null) {
    return settled ? REMOVED : PENDING;
  }
  if (!response.covered) return UNCOVERED;
  const elapsedSeconds = Math.max(0, (nowMs - receivedAtMs) / 1000);
  const status =
    response.feed === null || response.status === "unavailable"
      ? "unavailable"
      : response.status === "stale"
        ? "stale"
        : feedStatus(response.feed, elapsedSeconds);
  if (status === "unavailable") return REMOVED;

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
          direction: vehicle.direction_id,
          timestamp: vehicle.timestamp,
          clockOffsetMs: receivedAtMs - response.generated_at * 1000,
        },
        geometry: { type: "Point", coordinates: [vehicle.lon, vehicle.lat] },
      }),
    );
  const age = response.feed?.age == null ? null : response.feed.age + elapsedSeconds;
  const scope = direction === null ? "sur cette ligne" : "dans ce sens";
  const count = features.length;
  const counted =
    count === 0 ? "" : `${count} véhicule${count > 1 ? "s" : ""} en circulation ${scope}.`;
  const message = !dimmed
    ? counted || `Aucun véhicule signalé ${scope} pour le moment.`
    : // Un flux « stale » de moins de 2 min, ou sans âge, l'est parce qu'il tait des véhicules.
      age !== null && age > STALE_AFTER_SECONDS
      ? join(counted, "Positions anciennes.")
      : join(counted, "Positions incomplètes, des véhicules peuvent manquer.");
  return {
    state: dimmed ? "dimmed" : "shown",
    vehicles: { type: "FeatureCollection", features },
    summary: {
      status: message,
      age: age === null ? "" : `Dernier relevé il y a ${readingAge(age)}.`,
    },
  };
}

const join = (...sentences: string[]) => sentences.filter(Boolean).join(" ");

const NO_SUMMARY: VehicleSummary = { status: "", age: "" };
const PENDING: VehicleDisplay = { state: "pending", vehicles: NONE, summary: NO_SUMMARY };
const REMOVED: VehicleDisplay = {
  state: "removed",
  vehicles: NONE,
  summary: { status: "Positions des véhicules indisponibles.", age: "" },
};
const UNCOVERED: VehicleDisplay = {
  state: "uncovered",
  vehicles: NONE,
  summary: { status: "La position des véhicules n'est pas publiée pour cette ligne.", age: "" },
};
/** Mise au point : dit pourquoi les passages de la rangée n'auront pas de véhicule. */
const UNCOVERED_FOCUS_SUMMARY: VehicleSummary = {
  status: "Cet exploitant ne publie pas la position de ses véhicules.",
  age: "",
};

/**
 * Âge d'un relevé, arrondi par défaut : à la dizaine de secondes, le rythme d'interrogation
 * (30 s) ne justifie pas plus de précision.
 */
export function readingAge(seconds: number): string {
  if (seconds < 10) return "moins de 10 s";
  if (seconds < 60) return `${Math.floor(seconds / 10) * 10} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min`;
  return `${Math.floor(seconds / 3600)} h`;
}
