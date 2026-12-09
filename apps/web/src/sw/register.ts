export type RegisterEnv = {
  /** Faux avec `pnpm dev` : un service worker y servirait de vieux fichiers. */
  readonly enabled: boolean;
  readonly container: Pick<ServiceWorkerContainer, "register"> | undefined;
  readonly loaded: () => boolean;
  readonly onLoad: (listener: () => void) => void;
  readonly onRegistered: (registration: ServiceWorkerRegistration) => void;
};

export const SERVICE_WORKER_URL = "/sw.js";

/**
 * Enregistre le service worker après l'événement `load` : son installation télécharge tout le
 * shell, qui ne doit pas concurrencer le premier affichage (budget Lighthouse de #27).
 */
export function registerServiceWorker(env: RegisterEnv): void {
  const { container } = env;
  if (!env.enabled || !container) return;
  const register = () => {
    // Sans service worker, l'app fonctionne en ligne comme avant : l'échec n'a rien à afficher.
    container
      .register(SERVICE_WORKER_URL)
      .then(env.onRegistered)
      .catch(() => {});
  };
  if (env.loaded()) register();
  else env.onLoad(register);
}

export function browserRegisterEnv(onRegistered: RegisterEnv["onRegistered"]): RegisterEnv {
  return {
    enabled: import.meta.env.PROD,
    container: "serviceWorker" in navigator ? navigator.serviceWorker : undefined,
    loaded: () => document.readyState === "complete",
    onLoad: (listener) => window.addEventListener("load", listener, { once: true }),
    onRegistered,
  };
}
