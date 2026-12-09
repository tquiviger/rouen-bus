import {
  addDays,
  feedStatus,
  type LineVehicle,
  type LineVehicles,
  networkDate,
  STALE_AFTER_SECONDS,
  serviceTimeToInstant,
} from "@rouen-bus/core";
import type { RealtimeSnapshot } from "../stop/realtimeDisplay.ts";
import type { FocusDeparture, MapFocus } from "./mapFocus.ts";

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
    /** Véhicule suivi (mise au point) : attente de son passage, son étiquette. */
    wait?: string;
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

/**
 * Passage de la mise au point et son véhicule suivi : null pour un passage supprimé, un trajet
 * sans position, ou de plus de 2 min, et pour tous quand l'état n'est ni `shown` ni `dimmed` :
 * lire `state` pour dire pourquoi, pas la longueur de la liste.
 */
export type FollowedDeparture = { departure: FocusDeparture; vehicle: LineVehicle | null };

export type VehicleDisplay = {
  state: VehicleState;
  vehicles: VehicleCollection;
  summary: VehicleSummary;
  /** Un par passage de la mise au point, dans son ordre. Vide sans mise au point. */
  followed: readonly FollowedDeparture[];
};

/**
 * Véhicules du sens `direction` à dessiner, à l'instant `nowMs` du client. `direction` null :
 * sens inconnu dans le GTFS, tous les véhicules de la ligne.
 * La réponse vieillit entre deux relevés : une position de plus de 2 min disparaît, et le flux
 * passe à `stale` comme le temps réel d'une zone d'arrêt.
 * Avec une mise au point, seuls les véhicules des passages listés, joints par trajet, sont
 * dessinés, et le résumé ne dit que l'état des positions, sans compter les véhicules.
 */
export function vehicleDisplay(
  snapshot: RealtimeSnapshot<LineVehicles>,
  nowMs: number,
  direction: 0 | 1 | null,
  focus?: MapFocus,
): VehicleDisplay {
  const reading = readVehicles(snapshot, nowMs);
  return focus ? focusDisplay(reading, focus.departures, nowMs) : lineDisplay(reading, direction);
}

/** Réponse lue à l'instant du client : positions de moins de 2 min, état et âge du flux. */
type Reading =
  | { state: "pending" | "removed" | "uncovered" }
  | {
      state: "shown" | "dimmed";
      vehicles: readonly LineVehicle[];
      /** Âge du flux en secondes, null sans horodatage d'en-tête. */
      age: number | null;
      clockOffsetMs: number;
    };

function readVehicles(
  { response, receivedAtMs, settled }: RealtimeSnapshot<LineVehicles>,
  nowMs: number,
): Reading {
  if (response === null || receivedAtMs === null) {
    return { state: settled ? "removed" : "pending" };
  }
  if (!response.covered) return { state: "uncovered" };
  const elapsedSeconds = Math.max(0, (nowMs - receivedAtMs) / 1000);
  const status =
    response.feed === null || response.status === "unavailable"
      ? "unavailable"
      : response.status === "stale"
        ? "stale"
        : feedStatus(response.feed, elapsedSeconds);
  if (status === "unavailable") return { state: "removed" };
  return {
    state: status === "stale" ? "dimmed" : "shown",
    vehicles: response.vehicles
      .filter(
        (vehicle) =>
          response.generated_at - vehicle.timestamp + elapsedSeconds <= STALE_AFTER_SECONDS,
      )
      // Absente d'une réponse mise en cache avant #128 : lue comme inconnue.
      .map((vehicle) => ({ ...vehicle, current_stop: vehicle.current_stop ?? null })),
    age: response.feed?.age == null ? null : response.feed.age + elapsedSeconds,
    clockOffsetMs: receivedAtMs - response.generated_at * 1000,
  };
}

function lineDisplay(reading: Reading, direction: 0 | 1 | null): VehicleDisplay {
  switch (reading.state) {
    case "pending":
      return PENDING;
    case "removed":
      return REMOVED;
    case "uncovered":
      return UNCOVERED;
  }
  const dimmed = reading.state === "dimmed";
  const features = reading.vehicles
    .filter((vehicle) => direction === null || vehicle.direction_id === direction)
    .map((vehicle) => vehicleFeature(vehicle, dimmed, reading.clockOffsetMs));
  const scope = direction === null ? "sur cette ligne" : "dans ce sens";
  const count = features.length;
  const counted =
    count === 0 ? "" : `${count} véhicule${count > 1 ? "s" : ""} en circulation ${scope}.`;
  return {
    state: reading.state,
    vehicles: { type: "FeatureCollection", features },
    summary: {
      status: dimmed
        ? join(counted, staleMessage(reading.age))
        : counted || `Aucun véhicule signalé ${scope} pour le moment.`,
      age: ageText(reading.age),
    },
    followed: [],
  };
}

/**
 * Véhicules des passages listés, joints par trajet quel que soit le temps réel du passage. Les
 * autres véhicules de la ligne sont masqués. Le flux ne date pas les trajets, et un trajet
 * revient chaque jour de son service : dans le doute, pas de véhicule. Seul le premier passage
 * listé d'un trajet peut recevoir le sien, s'il est d'une journée de service en cours.
 */
function focusDisplay(
  reading: Reading,
  departures: readonly FocusDeparture[],
  nowMs: number,
): VehicleDisplay {
  if (!("vehicles" in reading)) {
    return {
      state: reading.state,
      vehicles: NONE,
      summary: FOCUS_SUMMARIES[reading.state],
      followed: departures.map((departure) => ({ departure, vehicle: null })),
    };
  }
  const byTrip = new Map<string, LineVehicle>();
  for (const vehicle of reading.vehicles) {
    if (!byTrip.has(vehicle.trip_id)) byTrip.set(vehicle.trip_id, vehicle);
  }
  const inProgress = servicesInProgress(nowMs);
  const followed = departures.map((departure, index): FollowedDeparture => {
    const first = departures.findIndex((other) => other.tripId === departure.tripId) === index;
    const eligible =
      first && departure.kind !== "cancelled" && inProgress.includes(departure.serviceDate);
    return { departure, vehicle: eligible ? (byTrip.get(departure.tripId) ?? null) : null };
  });

  const dimmed = reading.state === "dimmed";
  const features: VehicleFeature[] = [];
  for (const { departure, vehicle } of followed) {
    if (vehicle === null) continue;
    const feature = vehicleFeature(vehicle, dimmed, reading.clockOffsetMs);
    features.push({ ...feature, properties: { ...feature.properties, wait: departure.wait } });
  }
  return {
    state: reading.state,
    vehicles: { type: "FeatureCollection", features },
    summary: { status: dimmed ? staleMessage(reading.age) : "", age: ageText(reading.age) },
    followed,
  };
}

/**
 * Journée de service commencée en dernier à `nowMs`, et la précédente, dont des trajets roulent
 * encore après minuit. Une journée ne commence pas toujours à minuit : 23:00 la veille du passage
 * à l'heure d'été, 01:00 au passage à l'heure d'hiver.
 */
function servicesInProgress(nowMs: number): readonly string[] {
  const started = (date: string) => serviceTimeToInstant(date, 0).getTime() <= nowMs;
  const date = networkDate(new Date(nowMs));
  const next = addDays(date, 1);
  const current = started(next) ? next : started(date) ? date : addDays(date, -1);
  return [current, addDays(current, -1)];
}

function vehicleFeature(
  vehicle: LineVehicle,
  dimmed: boolean,
  clockOffsetMs: number,
): VehicleFeature {
  return {
    type: "Feature",
    properties: {
      id: vehicle.vehicle_id,
      heading: vehicle.bearing !== null,
      bearing: vehicle.bearing ?? 0,
      dimmed,
      direction: vehicle.direction_id,
      timestamp: vehicle.timestamp,
      clockOffsetMs,
    },
    geometry: { type: "Point", coordinates: [vehicle.lon, vehicle.lat] },
  };
}

/** Un flux « stale » de moins de 2 min, ou sans âge, l'est parce qu'il tait des véhicules. */
const staleMessage = (age: number | null): string =>
  age !== null && age > STALE_AFTER_SECONDS
    ? "Positions anciennes."
    : "Positions incomplètes, des véhicules peuvent manquer.";

const ageText = (age: number | null): string =>
  age === null ? "" : `Dernier relevé il y a ${readingAge(age)}.`;

const join = (...sentences: string[]) => sentences.filter(Boolean).join(" ");

const NONE: VehicleCollection = { type: "FeatureCollection", features: [] };
const NO_SUMMARY: VehicleSummary = { status: "", age: "" };
const PENDING: VehicleDisplay = {
  state: "pending",
  vehicles: NONE,
  summary: NO_SUMMARY,
  followed: [],
};
const REMOVED: VehicleDisplay = {
  state: "removed",
  vehicles: NONE,
  summary: { status: "Positions des véhicules indisponibles.", age: "" },
  followed: [],
};
const UNCOVERED: VehicleDisplay = {
  state: "uncovered",
  vehicles: NONE,
  summary: { status: "La position des véhicules n'est pas publiée pour cette ligne.", age: "" },
  followed: [],
};
/** Mise au point sans positions : dit pourquoi les passages de la rangée n'ont pas de véhicule. */
const FOCUS_SUMMARIES: Record<"pending" | "removed" | "uncovered", VehicleSummary> = {
  pending: NO_SUMMARY,
  removed: REMOVED.summary,
  uncovered: { status: "Cet exploitant ne publie pas la position de ses véhicules.", age: "" },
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
