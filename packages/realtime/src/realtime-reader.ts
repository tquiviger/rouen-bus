import { decodeTripUpdates, type StopTimeUpdate } from "./decode-trip-updates.ts";

export const OPERATORS = ["TCAR", "TAE", "TNI"] as const;
export type Operator = (typeof OPERATORS)[number];

// En lecture seule : le même objet est servi depuis le cache pendant 20 s.
export type FeedResult =
  | {
      readonly operator: Operator;
      readonly ok: true;
      /** Horodatage d'en-tête du flux, en secondes POSIX. */
      readonly timestamp: number | null;
      readonly stopTimeUpdates: readonly StopTimeUpdate[];
    }
  | { readonly operator: Operator; readonly ok: false; readonly error: string };

export interface RealtimeReaderOptions {
  fetch?: typeof fetch;
  /** Délai maximal par flux, corps de la réponse compris. Sans valeur, aucun délai. */
  timeoutMs?: number;
  /** Horloge en millisecondes, remplaçable dans les tests. */
  now?: () => number;
}

const CACHE_TTL_MS = 20_000;

export interface RealtimeReader {
  /** Ne rejette jamais : un flux en échec donne un résultat `ok: false`. */
  read(): Promise<readonly FeedResult[]>;
}

export function feedUrl(operator: Operator): string {
  return `https://api.mrn.cityway.fr/dataflow/horaire-tc-tr/download?dataFormat=gtfs-rt&provider=${operator}`;
}

export function createRealtimeReader(options: RealtimeReaderOptions = {}): RealtimeReader {
  const fetchFeed = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  let cache: { startedAt: number; results: Promise<readonly FeedResult[]> } | null = null;

  async function readFeed(operator: Operator): Promise<FeedResult> {
    try {
      const response = await fetchFeed(
        feedUrl(operator),
        options.timeoutMs === undefined ? {} : { signal: AbortSignal.timeout(options.timeoutMs) },
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const feed = decodeTripUpdates(new Uint8Array(await response.arrayBuffer()));
      return { operator, ok: true, ...feed };
    } catch (error) {
      return { operator, ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  return {
    read() {
      // La durée de cache part du début de la lecture : une lecture en cours sert aussi les appels simultanés.
      if (cache === null || now() - cache.startedAt >= CACHE_TTL_MS) {
        cache = { startedAt: now(), results: Promise.all(OPERATORS.map(readFeed)) };
      }
      return cache.results;
    },
  };
}
