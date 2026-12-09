import type { RealtimePassage, StopRealtime } from "@rouen-bus/core";
import type { RealtimeReader } from "./realtime-reader.ts";

export interface StopRealtimeDependencies {
  reader: RealtimeReader;
  /** stop_id des quais d'une zone d'arrêt, undefined si elle n'existe pas. */
  platformsOf: (stopAreaId: string) => readonly string[] | undefined;
  /** Horloge en millisecondes. */
  now: () => number;
}

/** Un véhicule annoncé il y a moins d'une minute peut encore être à quai. */
const PAST_GRACE_SECONDS = 60;

// Le lecteur garde les flux 20 s par instance : le CDN aligne sa durée de cache dessus.
const CACHE_CONTROL = "public, s-maxage=20, stale-while-revalidate=40";
const NOT_FOUND_CACHE_CONTROL = "public, s-maxage=300";

const PATH = /^\/api\/stops\/([^/]+)\/realtime\/?$/;

function stopAreaIdOf(request: Request): string | null {
  const url = new URL(request.url);
  // Le routage de Vercel réécrit le segment dynamique en paramètre de requête.
  const routed = url.searchParams.get("stopAreaId");
  if (routed !== null) return routed;
  const match = PATH.exec(url.pathname);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

function byTime(a: RealtimePassage, b: RealtimePassage): number {
  return (a.time ?? Number.POSITIVE_INFINITY) - (b.time ?? Number.POSITIVE_INFINITY);
}

/** `GET /api/stops/{stopAreaId}/realtime`, indépendant du format des Vercel Functions. */
export async function handleStopRealtimeRequest(
  request: Request,
  { reader, platformsOf, now }: StopRealtimeDependencies,
): Promise<Response> {
  const stopAreaId = stopAreaIdOf(request);
  const platformIds = stopAreaId === null ? undefined : platformsOf(stopAreaId);
  if (platformIds === undefined) {
    return Response.json(
      { error: "Zone d'arrêt inconnue" },
      { status: 404, headers: { "Cache-Control": NOT_FOUND_CACHE_CONTROL } },
    );
  }

  const feeds = await reader.read();
  const nowSeconds = Math.floor(now() / 1000);
  const platforms = new Set(platformIds);
  const passages: RealtimePassage[] = [];
  for (const feed of feeds) {
    if (!feed.ok) continue;
    for (const update of feed.stopTimeUpdates) {
      if (!platforms.has(update.stopId)) continue;
      if (update.time !== null && update.time < nowSeconds - PAST_GRACE_SECONDS) continue;
      passages.push({
        operator: feed.operator,
        trip_id: update.tripId,
        stop_id: update.stopId,
        stop_sequence: update.stopSequence,
        time: update.time,
        delay: update.delay,
        skipped: update.skipped,
      });
    }
  }

  const body: StopRealtime = {
    generated_at: nowSeconds,
    feeds: feeds.map((feed) => ({
      operator: feed.operator,
      ok: feed.ok,
      timestamp: feed.ok ? feed.timestamp : null,
    })),
    passages: passages.sort(byTime),
  };
  return Response.json(body, { headers: { "Cache-Control": CACHE_CONTROL } });
}

export interface StopRealtimeHandlerOptions {
  reader: RealtimeReader;
  /** Correspondance zone d'arrêt vers quais, chargée une fois par instance. */
  loadPlatforms: () => Promise<ReadonlyMap<string, readonly string[]>>;
  now: () => number;
}

/** Handler de la fonction : charge la correspondance des quais à la première requête. */
export function createStopRealtimeHandler({
  reader,
  loadPlatforms,
  now,
}: StopRealtimeHandlerOptions): (request: Request) => Promise<Response> {
  let platforms: Promise<ReadonlyMap<string, readonly string[]>> | null = null;

  return async (request) => {
    platforms ??= loadPlatforms().catch((error: unknown) => {
      // Un échec ne reste pas en cache : la requête suivante relit le fichier.
      platforms = null;
      throw error;
    });
    let loaded: ReadonlyMap<string, readonly string[]>;
    try {
      loaded = await platforms;
    } catch (error) {
      console.error("Correspondance des quais illisible", error);
      return Response.json(
        { error: "Données des arrêts indisponibles" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    return handleStopRealtimeRequest(request, {
      reader,
      platformsOf: (stopAreaId) => loaded.get(stopAreaId),
      now,
    });
  };
}
