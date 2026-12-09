export type MissingModuleEnv = {
  /** Échec d'un import à la demande (`vite:preloadError`). */
  readonly onModuleError: (listener: () => void) => void;
  readonly online: () => boolean;
  /** `sessionStorage`, qui peut lever une exception (stockage bloqué). */
  readonly storage: () => Pick<Storage, "getItem" | "setItem">;
  /** Identifie le build chargé (`__BUILD_ID__`) : la marque d'un build ne bloque pas le suivant. */
  readonly buildId: string;
  readonly reload: () => void;
};

const RELOADED_KEY = "rouen-bus:module-reload";

/**
 * Un module chargé à la demande introuvable vient d'une ancienne version encore ouverte après un
 * déploiement : la page se recharge, une seule fois par build et par session.
 */
export function reloadOnMissingModule(env: MissingModuleEnv): void {
  env.onModuleError(() => {
    if (!env.online()) return;
    try {
      const storage = env.storage();
      if (storage.getItem(RELOADED_KEY) === env.buildId) return;
      storage.setItem(RELOADED_KEY, env.buildId);
    } catch {
      return;
    }
    env.reload();
  });
}

export function browserMissingModuleEnv(reload: () => void): MissingModuleEnv {
  return {
    onModuleError: (listener) => window.addEventListener("vite:preloadError", listener),
    online: () => navigator.onLine,
    storage: () => window.sessionStorage,
    buildId: __BUILD_ID__,
    reload,
  };
}
