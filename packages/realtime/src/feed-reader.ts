// En lecture seule : le même objet est servi depuis le cache pendant 20 s.
export type FeedReadResult<O extends string, T extends object> =
  | ({ readonly operator: O; readonly ok: true } & Readonly<T>)
  | { readonly operator: O; readonly ok: false; readonly error: string };

export interface FeedSource<O extends string, T extends object> {
  /** URL du flux de chaque exploitant. L'ordre des clés est l'ordre de lecture par défaut. */
  feedUrls: Readonly<Record<O, string>>;
  /** Peut lever une erreur : le flux donne alors un résultat `ok: false`. */
  decode: (body: Uint8Array) => T;
}

export interface FeedReaderOptions {
  fetch?: typeof fetch;
  /** Délai maximal par flux, corps de la réponse compris. 3 s par défaut. */
  timeoutMs?: number;
  /** Horloge en millisecondes, remplaçable dans les tests. */
  now?: () => number;
}

export interface FeedReader<O extends string, T extends object> {
  /**
   * Un résultat par exploitant demandé (tous par défaut), dans l'ordre demandé. N'attend que
   * ces flux. Ne rejette jamais : un flux en échec donne un résultat `ok: false`.
   */
  read(operators?: readonly O[]): Promise<readonly FeedReadResult<O, T>[]>;
}

const CACHE_TTL_MS = 20_000;
// Court, pour que la fonction voie vite le retour d'un flux et que le cache CDN réduit serve.
const FAILURE_TTL_MS = 5_000;
const DEFAULT_TIMEOUT_MS = 3_000;

export function createFeedReader<O extends string, T extends object>(
  { feedUrls, decode }: FeedSource<O, T>,
  options: FeedReaderOptions = {},
): FeedReader<O, T> {
  const fetchFeed = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const allOperators = Object.keys(feedUrls) as O[];
  const cache = new Map<O, { expiresAt: number; result: Promise<FeedReadResult<O, T>> }>();

  async function download(operator: O, signal: AbortSignal): Promise<FeedReadResult<O, T>> {
    const response = await fetchFeed(feedUrls[operator], { signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const feed = decode(new Uint8Array(await response.arrayBuffer()));
    return { operator, ok: true, ...feed };
  }

  async function readFeed(operator: O): Promise<FeedReadResult<O, T>> {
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

  function cachedFeed(operator: O): Promise<FeedReadResult<O, T>> {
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
    read(operators = allOperators) {
      return Promise.all(operators.map(cachedFeed));
    },
  };
}
