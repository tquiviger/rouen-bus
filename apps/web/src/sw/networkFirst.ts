/** Signale une réponse venue de la copie hors ligne plutôt que du réseau. */
export const OFFLINE_COPY_HEADER = "X-Offline-Copy";

export const NETWORK_TIMEOUT_MS = 4000;

export type NetworkFirstDeps = {
  readonly fetch: (request: Request) => Promise<Response>;
  /** Le service worker ne remplit pas la copie : la page s'en charge (offline/offlineCopy.ts). */
  readonly matchCopy: (request: Request) => Promise<Response | undefined>;
  readonly timeoutMs?: number;
};

type Outcome =
  | { kind: "response"; response: Response }
  | { kind: "error"; error: unknown }
  | { kind: "timeout" };

function fromCopy(copy: Response): Response {
  const headers = new Headers(copy.headers);
  headers.set(OFFLINE_COPY_HEADER, "1");
  return new Response(copy.body, { status: copy.status, statusText: copy.statusText, headers });
}

/**
 * Réseau d'abord. Après un échec ou le délai dépassé, la copie hors ligne si elle a le
 * fichier. Sans copie, un délai dépassé continue d'attendre le réseau et un échec se propage :
 * la page affiche « Connexion indisponible ». Une réponse HTTP d'erreur vient du réseau et
 * passe telle quelle.
 */
export async function networkFirst(request: Request, deps: NetworkFirstDeps): Promise<Response> {
  const network = deps.fetch(request);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const outcome = await Promise.race<Outcome>([
    network.then(
      (response) => ({ kind: "response", response }),
      (error: unknown) => ({ kind: "error", error }),
    ),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve({ kind: "timeout" }), deps.timeoutMs ?? NETWORK_TIMEOUT_MS);
    }),
  ]);
  clearTimeout(timer);
  if (outcome.kind === "response") return outcome.response;
  const copy = await deps.matchCopy(request);
  if (copy) return fromCopy(copy);
  if (outcome.kind === "error") throw outcome.error;
  return network;
}
