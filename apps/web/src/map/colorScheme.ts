import { useSyncExternalStore } from "react";
import type { ColorScheme } from "./mapStyle.ts";

/** Même règle que tokens.css : `data-theme` sur <html> l'emporte sur le réglage du système. */
export function colorScheme(dataTheme: string | undefined, prefersDark: boolean): ColorScheme {
  if (dataTheme === "light" || dataTheme === "dark") return dataTheme;
  return prefersDark ? "dark" : "light";
}

const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", onChange);
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => {
    query.removeEventListener("change", onChange);
    observer.disconnect();
  };
}

const snapshot = (): ColorScheme =>
  colorScheme(document.documentElement.dataset.theme, window.matchMedia(DARK_QUERY).matches);

/** Thème affiché par l'app, mis à jour quand le système ou `data-theme` change. */
export function useColorScheme(): ColorScheme {
  return useSyncExternalStore(subscribe, snapshot, () => "light");
}
