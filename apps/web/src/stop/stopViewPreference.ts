export type StopView = "line" | "hour";

const STORAGE_KEY = "rouen-bus:stop-view";

type PreferenceStorage = Pick<Storage, "getItem" | "setItem">;

/** Dernier onglet choisi sur une page arrêt, « Par ligne » par défaut. */
export function readStopView(storage: PreferenceStorage | undefined): StopView {
  try {
    return storage?.getItem(STORAGE_KEY) === "hour" ? "hour" : "line";
  } catch {
    // Navigation privée ou stockage bloqué : l'onglet par défaut suffit.
    return "line";
  }
}

export function writeStopView(storage: PreferenceStorage | undefined, view: StopView): void {
  try {
    storage?.setItem(STORAGE_KEY, view);
  } catch {
    // Même cas que readStopView : le choix vaut pour la visite en cours seulement.
  }
}

/** localStorage, ou undefined quand y accéder lève une exception (Safari, cookies bloqués). */
export function browserStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}
