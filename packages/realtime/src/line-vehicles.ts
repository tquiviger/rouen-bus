import type { LineRoutes, LineVehicle, LineVehicleFeed, LineVehicles } from "@rouen-bus/core";
// Chemin relatif pour les valeurs : la fonction déployée ne résout pas `@rouen-bus/core`
// (voir api/stops/[stopAreaId]/realtime.ts). Les imports de types sont effacés à la compilation.
import { feedAge, feedStatus, STALE_AFTER_SECONDS } from "../../core/src/realtime-status.ts";
import {
  DEGRADED_CACHE_CONTROL,
  LIVE_CACHE_CONTROL,
  loadOnce,
  NOT_FOUND_CACHE_CONTROL,
} from "./http-cache.ts";
import { VEHICLE_OPERATORS, type VehicleOperator, type VehicleReader } from "./vehicle-reader.ts";

export interface LineVehiclesDependencies {
  reader: VehicleReader;
  /** Exploitant et route_id d'une ligne, undefined si elle n'existe pas. */
  lineRoutesOf: (lineId: string) => LineRoutes | undefined;
  /** Zone d'arrêt (StopArea.id) d'un quai (stop_id), undefined s'il est inconnu. */
  stopAreaOfPlatform: (stopId: string) => string | undefined;
  /** Horloge en millisecondes. */
  now: () => number;
}

// Une ligne sans flux ne le devient qu'avec une nouvelle publication de la Métropole.
const NOT_COVERED_CACHE_CONTROL = "public, s-maxage=3600";

const PATH = /^\/api\/lines\/([^/]+)\/vehicles\/?$/;
// Nom du fichier de la fonction : le routage de Vercel peut le laisser dans le chemin et
// passer la ligne en paramètre de requête.
const VERCEL_SEGMENT = "[lineId]";

function lineIdOf(request: Request): string | null {
  const url = new URL(request.url);
  const segment = PATH.exec(url.pathname)?.[1];
  if (segment !== undefined) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return null;
    }
    if (decoded !== VERCEL_SEGMENT) return decoded;
  }
  return url.searchParams.get("lineId");
}

function isVehicleOperator(operator: string): operator is VehicleOperator {
  return (VEHICLE_OPERATORS as readonly string[]).includes(operator);
}

function round5(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}

/** `GET /api/lines/{lineId}/vehicles`, indépendant du format des Vercel Functions. */
export async function handleLineVehiclesRequest(
  request: Request,
  { reader, lineRoutesOf, stopAreaOfPlatform, now }: LineVehiclesDependencies,
): Promise<Response> {
  const lineId = lineIdOf(request);
  const line = lineId === null ? undefined : lineRoutesOf(lineId);
  if (line === undefined) {
    return Response.json(
      { error: "Ligne inconnue" },
      { status: 404, headers: { "Cache-Control": NOT_FOUND_CACHE_CONTROL } },
    );
  }

  const nowSeconds = Math.floor(now() / 1000);
  if (!isVehicleOperator(line.operator)) {
    const body: LineVehicles = {
      generated_at: nowSeconds,
      covered: false,
      status: "unavailable",
      feed: null,
      vehicles: [],
    };
    return Response.json(body, { headers: { "Cache-Control": NOT_COVERED_CACHE_CONTROL } });
  }

  const [result] = await reader.read([line.operator]);
  const age = result?.ok ? feedAge(result.timestamp, nowSeconds) : null;
  const feed: LineVehicleFeed = {
    operator: line.operator,
    ok: result?.ok ?? false,
    // Un horodatage à 0 est la valeur par défaut du protobuf : feedAge le traite comme absent.
    timestamp: result?.ok && age !== null ? result.timestamp : null,
    age,
  };
  const routeIds = new Set(line.routeIds);
  const vehicles: LineVehicle[] = [];
  let withoutRoute = 0;
  for (const vehicle of result?.ok ? result.vehicles : []) {
    if (vehicle.routeId === "") withoutRoute += 1;
    if (!routeIds.has(vehicle.routeId)) continue;
    // Sans heure de relevé, la position date au mieux de l'en-tête du flux. Une heure dans le
    // futur (horloge du flux en avance) est ramenée à celle du serveur, qui seule fait foi.
    const reported = vehicle.timestamp || feed.timestamp;
    if (!reported) continue;
    const timestamp = Math.min(reported, nowSeconds);
    if (nowSeconds - timestamp > STALE_AFTER_SECONDS) continue;
    const stopAreaId = vehicle.stopId === null ? undefined : stopAreaOfPlatform(vehicle.stopId);
    vehicles.push({
      vehicle_id: vehicle.vehicleId,
      trip_id: vehicle.tripId,
      direction_id: vehicle.directionId,
      lat: round5(vehicle.lat),
      lon: round5(vehicle.lon),
      bearing: vehicle.bearing === null ? null : Math.round(vehicle.bearing),
      timestamp,
      current_stop:
        stopAreaId === undefined
          ? null
          : { stop_area_id: stopAreaId, status: vehicle.currentStatus },
    });
  }

  // Un flux sans horodatage, ou dont des véhicules n'ont pas de route_id, peut taire des
  // véhicules de la ligne : une liste vide n'y prouve pas une ligne sans véhicule.
  const incomplete = feed.ok && (age === null || withoutRoute > 0);
  const status = incomplete ? "stale" : feedStatus({ ok: feed.ok, age });
  const body: LineVehicles = { generated_at: nowSeconds, covered: true, status, feed, vehicles };
  const cacheControl = status === "live" ? LIVE_CACHE_CONTROL : DEGRADED_CACHE_CONTROL;
  return Response.json(body, { headers: { "Cache-Control": cacheControl } });
}

function isLineRoutes(value: unknown): value is LineRoutes {
  if (typeof value !== "object" || value === null) return false;
  const { operator, routeIds } = value as Record<string, unknown>;
  return (
    typeof operator === "string" &&
    operator !== "" &&
    Array.isArray(routeIds) &&
    routeIds.length > 0 &&
    routeIds.every((routeId) => typeof routeId === "string" && routeId !== "")
  );
}

/**
 * Lit le contenu de `line-routes.json`. Lève une erreur sur un fichier mal formé : passé à
 * `createLineVehiclesHandler`, il donne alors une 503 et sera relu à la requête suivante.
 */
export function parseLineRoutes(json: string): Map<string, LineRoutes> {
  const parsed: unknown = JSON.parse(json);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("line-routes.json : objet attendu");
  }
  const entries = Object.entries(parsed);
  for (const [lineId, lineRoutes] of entries) {
    if (!isLineRoutes(lineRoutes)) throw new Error(`line-routes.json : ligne ${lineId} invalide`);
  }
  return new Map(entries as [string, LineRoutes][]);
}

export interface LineVehiclesHandlerOptions {
  reader: VehicleReader;
  /** Correspondance ligne vers exploitant et route_id, chargée une fois par instance. */
  loadLineRoutes: () => Promise<ReadonlyMap<string, LineRoutes>>;
  /** Quais par zone d'arrêt (`stop-platforms.json`), chargés une fois par instance. */
  loadPlatforms: () => Promise<ReadonlyMap<string, readonly string[]>>;
  now: () => number;
}

/** Zone d'arrêt de chaque quai. Le pipeline range chaque quai dans une seule zone. */
function stopAreaByPlatform(
  platforms: ReadonlyMap<string, readonly string[]>,
): ReadonlyMap<string, string> {
  const byPlatform = new Map<string, string>();
  for (const [stopAreaId, platformIds] of platforms) {
    for (const platformId of platformIds) byPlatform.set(platformId, stopAreaId);
  }
  return byPlatform;
}

const NO_PLATFORMS: ReadonlyMap<string, string> = new Map();

/**
 * Handler de la fonction : charge les correspondances des lignes et des quais à la première
 * requête. Sans la seconde, les véhicules restent servis, sans zone d'arrêt courante.
 */
export function createLineVehiclesHandler({
  reader,
  loadLineRoutes,
  loadPlatforms,
  now,
}: LineVehiclesHandlerOptions): (request: Request) => Promise<Response> {
  const lineRoutes = loadOnce(loadLineRoutes);
  const platforms = loadOnce(async () => stopAreaByPlatform(await loadPlatforms()));

  return async (request) => {
    const [routesResult, platformsResult] = await Promise.allSettled([lineRoutes(), platforms()]);
    if (platformsResult.status === "rejected") {
      console.error("Correspondance des quais illisible", platformsResult.reason);
    }
    if (routesResult.status === "rejected") {
      console.error("Correspondance des lignes illisible", routesResult.reason);
      return Response.json(
        { error: "Données des lignes indisponibles" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    const byPlatform =
      platformsResult.status === "fulfilled" ? platformsResult.value : NO_PLATFORMS;
    const response = await handleLineVehiclesRequest(request, {
      reader,
      lineRoutesOf: (lineId) => routesResult.value.get(lineId),
      stopAreaOfPlatform: (stopId) => byPlatform.get(stopId),
      now,
    });
    // Seul le cache d'un flux à jour est raccourci, pour que le CDN ne prolonge pas les zones
    // d'arrêt courantes manquantes : une ligne non couverte ou inconnue garde le sien.
    if (
      platformsResult.status === "rejected" &&
      response.headers.get("Cache-Control") === LIVE_CACHE_CONTROL
    ) {
      response.headers.set("Cache-Control", DEGRADED_CACHE_CONTROL);
    }
    return response;
  };
}

/**
 * Lit le contenu de `stop-platforms.json`. Lève une erreur sur un fichier mal formé : passé à
 * `createLineVehiclesHandler`, il prive alors les véhicules de zone d'arrêt courante.
 */
export function parseStopPlatforms(json: string): Map<string, readonly string[]> {
  const parsed: unknown = JSON.parse(json);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("stop-platforms.json : objet attendu");
  }
  const entries = Object.entries(parsed);
  for (const [stopAreaId, platformIds] of entries) {
    if (!Array.isArray(platformIds) || !platformIds.every((id) => typeof id === "string")) {
      throw new Error(`stop-platforms.json : zone d'arrêt ${stopAreaId} invalide`);
    }
  }
  return new Map(entries as [string, string[]][]);
}
