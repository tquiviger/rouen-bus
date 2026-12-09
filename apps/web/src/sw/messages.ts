// Partagé par la page et sw.ts : sans API du DOM, que tsconfig.sw.json ne connaît pas.

/** Envoyé par la page au service worker en attente : il s'active sans attendre la fermeture de l'app. */
export const SKIP_WAITING = { type: "skip-waiting" } as const;

export function isSkipWaiting(data: unknown): boolean {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { type?: unknown }).type === SKIP_WAITING.type
  );
}
