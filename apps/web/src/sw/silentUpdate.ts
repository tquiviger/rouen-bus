import { SKIP_WAITING } from "./messages.ts";
import { OFFLINE_COPY_HEADER } from "./networkFirst.ts";

export type WorkerLike = {
  readonly state: ServiceWorkerState;
  postMessage(message: unknown): void;
  addEventListener(type: "statechange", listener: () => void): void;
};

export type RegistrationLike = {
  readonly waiting: WorkerLike | null;
  readonly installing: WorkerLike | null;
  update(): Promise<unknown>;
  addEventListener(type: "updatefound", listener: () => void): void;
};

export type SilentUpdateEnv = {
  readonly registration: RegistrationLike;
  /** Un service worker contrôle la page (`navigator.serviceWorker.controller`). */
  readonly controlled: () => boolean;
  readonly onControllerChange: (listener: () => void) => void;
  readonly hidden: () => boolean;
  readonly onVisibilityChange: (listener: () => void) => void;
  readonly reload: () => void;
  /** `generatedAt` des données embarquées dans ce build, null sans données. */
  readonly builtDataDate: string | null;
  /** `generatedAt` de `/data/meta.json` sur le réseau, null hors ligne ou illisible. */
  readonly networkDataDate: () => Promise<string | null>;
  readonly now: () => number;
  readonly later: (run: () => void, ms: number) => void;
};

export type SilentUpdate = {
  /** Charge la dernière version tout de suite, page visible comprise : module introuvable. */
  reloadNow(): void;
};

/** Au-delà, la page cachée se recharge même sans `controllerchange` (événement perdu). */
const ACTIVATION_TIMEOUT_MS = 3_000;
/** Un écart persistant (déploiement en cours) ne relance pas la recherche à chaque retour. */
const DATA_DATE_CHECK_INTERVAL_MS = 5 * 60_000;

/**
 * Mise à jour silencieuse (#91) : une nouvelle version attend que la page passe en arrière-plan
 * pour s'activer, et la page ne se recharge que cachée. Un onglet resté ouvert ne voit pas de
 * nouveau service worker sans navigation : la date des données du réseau, différente de celle du
 * build, déclenche la recherche. Sinon le vieux shell lirait les `/data` du nouveau déploiement.
 */
export function startSilentUpdate(env: SilentUpdateEnv): SilentUpdate {
  const { registration } = env;
  // La première prise de contrôle (clients.claim) n'apporte pas de nouvelle version.
  let hadController = env.controlled();
  let newVersionInControl = false;
  // Module introuvable : recharger dès que la nouvelle version contrôle la page, même visible.
  let reloadNow = false;
  let reloading = false;
  let lastDataDateCheck = Number.NEGATIVE_INFINITY;

  const reload = () => {
    if (reloading) return;
    reloading = true;
    env.reload();
  };

  const activate = (worker: WorkerLike) => {
    worker.postMessage(SKIP_WAITING);
    env.later(() => {
      if (reloadNow || env.hidden()) reload();
    }, ACTIVATION_TIMEOUT_MS);
  };

  const activateIfHidden = () => {
    if (!env.hidden()) return;
    if (newVersionInControl) reload();
    else if (hadController && registration.waiting) activate(registration.waiting);
  };

  const watchInstalling = (worker: WorkerLike | null) => {
    worker?.addEventListener("statechange", () => {
      if (worker.state === "installed") {
        if (reloadNow) activate(registration.waiting ?? worker);
        else activateIfHidden();
      } else if (worker.state === "redundant" && reloadNow) {
        reload();
      }
    });
  };

  const checkDataDate = () => {
    if (env.builtDataDate === null) return;
    const now = env.now();
    if (now - lastDataDateCheck < DATA_DATE_CHECK_INTERVAL_MS) return;
    lastDataDateCheck = now;
    env
      .networkDataDate()
      .then((dataDate) => {
        if (dataDate !== null && dataDate !== env.builtDataDate) return registration.update();
      })
      // Hors ligne ou sans nouveau service worker : rien à faire avant la prochaine visite.
      .catch(() => {});
  };

  env.onControllerChange(() => {
    if (!hadController) {
      hadController = true;
      return;
    }
    newVersionInControl = true;
    if (reloadNow || env.hidden()) reload();
  });
  env.onVisibilityChange(() => {
    if (env.hidden()) activateIfHidden();
    else if (!newVersionInControl && !registration.waiting) checkDataDate();
  });
  registration.addEventListener("updatefound", () => watchInstalling(registration.installing));
  watchInstalling(registration.installing);
  checkDataDate();
  activateIfHidden();

  return {
    reloadNow() {
      reloadNow = true;
      if (!hadController || newVersionInControl) {
        reload();
        return;
      }
      if (registration.waiting) {
        activate(registration.waiting);
        return;
      }
      // Installation en cours : watchInstalling l'active une fois installée.
      if (registration.installing) return;
      // L'ancien shell, servi en cache d'abord, redemanderait le même module introuvable.
      registration.update().then(() => {
        if (registration.waiting) activate(registration.waiting);
        else if (!registration.installing) reload();
      }, reload);
    },
  };
}

async function fetchNetworkDataDate(): Promise<string | null> {
  if (!navigator.onLine) return null;
  const response = await fetch("/data/meta.json", { cache: "no-cache" });
  // Servie depuis la copie hors ligne : c'est la date de la copie, pas celle du déploiement.
  if (!response.ok || response.headers.has(OFFLINE_COPY_HEADER)) return null;
  const meta = (await response.json()) as { generatedAt?: unknown } | null;
  return typeof meta?.generatedAt === "string" ? meta.generatedAt : null;
}

export function browserSilentUpdateEnv(registration: ServiceWorkerRegistration): SilentUpdateEnv {
  const container = navigator.serviceWorker;
  return {
    registration,
    controlled: () => container.controller !== null,
    onControllerChange: (listener) => container.addEventListener("controllerchange", listener),
    hidden: () => document.visibilityState === "hidden",
    onVisibilityChange: (listener) => document.addEventListener("visibilitychange", listener),
    reload: () => window.location.reload(),
    builtDataDate: __DATA_META__?.generatedAt ?? null,
    networkDataDate: fetchNetworkDataDate,
    now: () => Date.now(),
    later: (run, ms) => {
      window.setTimeout(run, ms);
    },
  };
}
