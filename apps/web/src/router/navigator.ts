import { type LinkableRoute, parseRoute, type Route, routePath } from "./routes.ts";

/** Ce que le navigateur fournit au routeur. Remplacé par un historique en mémoire dans les tests. */
export type NavigatorEnv = {
  pathname: () => string;
  push: (path: string) => void;
  /** Écoute posée pour toute la vie de l'app : jamais retirée. */
  onPopState: (listener: () => void) => void;
  scrollToTop: () => void;
  /** Applique un changement d'écran, animé ou non. Le callback peut s'exécuter plus tard. */
  transition: (update: () => void) => void;
};

export type Navigator = {
  /** Écran courant. Même objet tant que l'URL ne change pas, comme l'exige `useSyncExternalStore`. */
  getRoute: () => Route;
  subscribe: (listener: () => void) => () => void;
  navigate: (route: LinkableRoute) => void;
};

export function createNavigator(env: NavigatorEnv): Navigator {
  const listeners = new Set<() => void>();
  let path = env.pathname();
  let route = parseRoute(path);

  // L'état change tout de suite : seul le rendu attend la transition. Sinon un double clic,
  // arrivé avant le rendu, verrait encore l'ancien écran et empilerait deux entrées.
  function readLocation(): boolean {
    const nextPath = env.pathname();
    if (nextPath === path) return false;
    path = nextPath;
    route = parseRoute(path);
    return true;
  }

  function notify() {
    for (const listener of listeners) listener();
  }

  env.onPopState(() => {
    if (readLocation()) env.transition(notify);
  });

  return {
    getRoute: () => route,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    navigate(target) {
      const targetPath = routePath(target);
      const currentPath = route.name === "notFound" ? path : routePath(route);
      if (targetPath === currentPath) return;
      env.push(targetPath);
      readLocation();
      env.transition(() => {
        notify();
        env.scrollToTop();
      });
    },
  };
}
