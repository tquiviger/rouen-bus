import { flushSync } from "react-dom";
import type { NavigatorEnv } from "./navigator.ts";

/** Historique du navigateur, avec une View Transition quand elle est disponible et souhaitée. */
export function browserEnv(): NavigatorEnv {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  return {
    pathname: () => window.location.pathname,
    push: (path) => window.history.pushState(null, "", path),
    onPopState: (listener) => window.addEventListener("popstate", listener),
    scrollToTop: () => window.scrollTo(0, 0),
    transition(update) {
      if (typeof document.startViewTransition !== "function" || reducedMotion.matches) {
        update();
        return;
      }
      // La View Transition capture le DOM après le callback : React doit avoir rendu le nouvel écran.
      document.startViewTransition(() => flushSync(update));
    },
  };
}
