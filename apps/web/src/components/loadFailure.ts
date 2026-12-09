/**
 * Cause d'un chargement raté, pour choisir le message. « Introuvable » n'en fait pas partie :
 * chaque chargeur le détecte lui-même (404 ou identifiant absent de l'index).
 */
export type LoadFailure = "network" | "server";

export const FAILURE_MESSAGES: Record<LoadFailure, string> = {
  network: "Connexion indisponible. Vérifiez votre accès à internet.",
  server: "Le service ne répond pas. Réessayez dans un instant.",
};

/** Échec dont la cause est déjà connue, transmis d'un chargeur à l'autre. */
export class FailedLoad extends Error {
  readonly failure: LoadFailure;
  constructor(failure: LoadFailure) {
    super(failure);
    this.failure = failure;
  }
}

// Node (tests) a un `navigator` sans `onLine`.
const browserOnline = (): boolean => globalThis.navigator?.onLine !== false;

/** `fetch` rejette par un TypeError quand la requête n'aboutit pas : coupure, DNS, CORS. */
export function loadFailure(error: unknown, online: boolean = browserOnline()): LoadFailure {
  if (!online) return "network";
  if (error instanceof FailedLoad) return error.failure;
  return error instanceof TypeError ? "network" : "server";
}
