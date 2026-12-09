// Dans le bundle initial : rien d'autre qu'un import à la demande.

export type StartEnv = {
  /** Faux avec `pnpm dev`, sans service worker pour servir la copie. */
  readonly enabled: boolean;
  /** Cache Storage disponible (contexte sécurisé). */
  readonly supported: boolean;
  readonly loaded: () => boolean;
  readonly onLoad: (listener: () => void) => void;
  readonly online: () => boolean;
  readonly onOnline: (listener: () => void) => void;
  readonly start: () => void;
};

/** Après l'événement `load` et en ligne seulement : la copie ne gêne pas le premier affichage. */
export function startOfflineCopyWhenReady(env: StartEnv): void {
  if (!env.enabled || !env.supported) return;
  // Le réseau peut retomber entre l'événement online et son traitement : il est revérifié.
  const whenOnline = () => {
    if (env.online()) env.start();
    else env.onOnline(whenOnline);
  };
  if (env.loaded()) whenOnline();
  else env.onLoad(whenOnline);
}

export function browserStartEnv(): StartEnv {
  return {
    enabled: import.meta.env.PROD,
    supported: "caches" in window,
    loaded: () => document.readyState === "complete",
    onLoad: (listener) => window.addEventListener("load", listener, { once: true }),
    online: () => navigator.onLine,
    onOnline: (listener) => window.addEventListener("online", listener, { once: true }),
    start: () => {
      // Échec du chargement (ancienne version encore ouverte) : la copie attendra la visite suivante.
      import("./offlineCopySync.ts")
        .then((module) => module.startOfflineCopySync())
        .catch(() => {});
    },
  };
}
