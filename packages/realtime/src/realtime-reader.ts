import {
  type CancelledTrip,
  decodeTripUpdates,
  type StopTimeUpdate,
} from "./decode-trip-updates.ts";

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
      readonly cancelledTrips: readonly CancelledTrip[];
    }
  | { readonly operator: Operator; readonly ok: false; readonly error: string };

export interface RealtimeReaderOptions {
  fetch?: typeof fetch;
  /** Délai maximal par flux, corps de la réponse compris. 3 s par défaut. */
  timeoutMs?: number;
  /** Horloge en millisecondes, remplaçable dans les tests. */
  now?: () => number;
}

const CACHE_TTL_MS = 20_000;
// Court, pour que la fonction voie vite le retour d'un flux et que le cache CDN réduit serve.
const FAILURE_TTL_MS = 5_000;
const DEFAULT_TIMEOUT_MS = 3_000;

export interface RealtimeReader {
  /**
   * Un résultat par exploitant demandé (tous par défaut), dans l'ordre demandé. N'attend que
   * ces flux. Ne rejette jamais : un flux en échec donne un résultat `ok: false`.
   */
  read(operators?: readonly Operator[]): Promise<readonly FeedResult[]>;
}

export function feedUrl(operator: Operator): string {
  return `https://api.mrn.cityway.fr/dataflow/horaire-tc-tr/download?dataFormat=gtfs-rt&provider=${operator}`;
}

export function createRealtimeReader(options: RealtimeReaderOptions = {}): RealtimeReader {
  const fetchFeed = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const cache = new Map<Operator, { expiresAt: number; result: Promise<FeedResult> }>();

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function download(operator: Operator, signal: AbortSignal): Promise<FeedResult> {
    const response = await fetchFeed(feedUrl(operator), { signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const feed = decodeTripUpdates(new Uint8Array(await response.arrayBuffer()));
    return { operator, ok: true, ...feed };
  }

  async function readFeed(operator: Operator): Promise<FeedResult> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // La course ne compte pas sur le signal : un fetch qui l'ignore bloquerait sinon la lecture
    // partagée par toutes les requêtes.
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        const error = new Error(`Délai de ${timeoutMs} ms dépassé`);
        controller.abort(error);
        reject(error);
      }, timeoutMs);
    });
    try {
      return await Promise.race([download(operator, controller.signal), timeout]);
    } catch (error) {
      return { operator, ok: false, error: error instanceof Error ? error.message : String(error) };
    } finally {
      clearTimeout(timer);
    }
  }

  function cachedFeed(operator: Operator): Promise<FeedResult> {
    const cached = cache.get(operator);
    if (cached !== undefined && now() < cached.expiresAt) return cached.result;
    // Un succès compte ses 20 s du début de la lecture, qui sert aussi les appels simultanés.
    // Un échec compte ses 5 s de sa fin : un délai dépassé en consomme déjà 3.
    const entry = { expiresAt: now() + CACHE_TTL_MS, result: readFeed(operator) };
    void entry.result.then((result) => {
      if (!result.ok) entry.expiresAt = now() + FAILURE_TTL_MS;
    });
    cache.set(operator, entry);
    return entry.result;
  }

  return {
    read(operators = OPERATORS) {
      return Promise.all(operators.map(cachedFeed));
    },
  };
}
