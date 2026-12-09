// Dans le bundle initial (accueil) : ce module ne doit rien importer de lourd.
import { useSyncExternalStore } from "react";
import { browserStorage } from "../stop/stopViewPreference.ts";

export const FAVOURITES_STORAGE_KEY = "rouen-bus:favourites";
const SCHEMA_VERSION = 1;

/**
 * Les noms sont ceux affichés à l'ajout : ils nomment le favori si sa zone d'arrêt ou sa ligne
 * disparaît d'un flux suivant. Les identifiants de zone d'arrêt ne sont pas garantis stables.
 */
export type StopFavourite = { kind: "stop"; stopAreaId: string; stopName: string };

export type DirectionFavourite = {
  kind: "direction";
  stopAreaId: string;
  stopName: string;
  lineId: string;
  lineName: string;
  /** direction_id du GTFS, null quand le flux ne le renseigne pas. */
  direction: 0 | 1 | null;
  /** Libellé du sens à l'ajout : « Technopôle ou Georges Braque ». */
  label: string;
};

export type Favourite = StopFavourite | DirectionFavourite;

export type FavouritesState = {
  /** Dans l'ordre d'ajout. */
  favourites: readonly Favourite[];
  /** false : stockage local indisponible, les favoris ne durent que le temps de la visite. */
  persisted: boolean;
};

export type FavouritesStore = {
  getState: () => FavouritesState;
  subscribe: (listener: () => void) => () => void;
  has: (favourite: Favourite) => boolean;
  /** Ajoute le favori, ou le retire s'il existe déjà, sur la valeur stockée la plus récente. */
  toggle: (favourite: Favourite) => void;
  /** Relit le stockage, modifié par un autre onglet. */
  reload: () => void;
};

type FavouritesStorage = Pick<Storage, "getItem" | "setItem">;

export function favouriteKey(favourite: Favourite): string {
  return favourite.kind === "stop"
    ? `stop:${favourite.stopAreaId}`
    : `direction:${favourite.stopAreaId}:${favourite.lineId}:${favourite.direction}`;
}

const isString = (value: unknown): value is string => typeof value === "string";

/** Entrée relue du stockage, recopiée champ par champ : rien d'autre n'y survit. */
function parseFavourite(value: unknown): Favourite | null {
  if (typeof value !== "object" || value === null) return null;
  const entry = value as Record<string, unknown>;
  if (!isString(entry.stopAreaId) || !isString(entry.stopName)) return null;
  const { stopAreaId, stopName } = entry;
  if (entry.kind === "stop") return { kind: "stop", stopAreaId, stopName };
  if (
    entry.kind !== "direction" ||
    !isString(entry.lineId) ||
    !isString(entry.lineName) ||
    !isString(entry.label) ||
    !(entry.direction === 0 || entry.direction === 1 || entry.direction === null)
  ) {
    return null;
  }
  return {
    kind: "direction",
    stopAreaId,
    stopName,
    lineId: entry.lineId,
    lineName: entry.lineName,
    direction: entry.direction,
    label: entry.label,
  };
}

/** Valeur illisible ou d'une autre version : aucun favori, la valeur sera réécrite. */
function parseFavourites(raw: string | null): Favourite[] {
  if (raw === null) return [];
  let stored: unknown;
  try {
    stored = JSON.parse(raw);
  } catch {
    return [];
  }
  const { version, favourites } = (stored ?? {}) as { version?: unknown; favourites?: unknown };
  if (version !== SCHEMA_VERSION || !Array.isArray(favourites)) return [];
  const byKey = new Map<string, Favourite>();
  for (const value of favourites) {
    const favourite = parseFavourite(value);
    if (favourite && !byKey.has(favouriteKey(favourite))) {
      byKey.set(favouriteKey(favourite), favourite);
    }
  }
  return [...byKey.values()];
}

export function createFavouritesStore(storage: FavouritesStorage | undefined): FavouritesStore {
  /** null : stockage absent ou bloqué (navigation privée, cookies refusés). */
  const read = (): Favourite[] | null => {
    if (storage === undefined) return null;
    try {
      return parseFavourites(storage.getItem(FAVOURITES_STORAGE_KEY));
    } catch {
      return null;
    }
  };
  const initial = read();
  let state: FavouritesState = { favourites: initial ?? [], persisted: initial !== null };
  const listeners = new Set<() => void>();
  const publish = (next: FavouritesState) => {
    state = next;
    for (const listener of listeners) listener();
  };

  const contains = (favourites: readonly Favourite[], key: string) =>
    favourites.some((existing) => favouriteKey(existing) === key);

  /** Valeur de référence : le stockage s'il est lisible, sinon la liste de la visite. */
  const latest = (): FavouritesState => {
    if (!state.persisted) return state;
    const stored = read();
    return stored === null
      ? { favourites: state.favourites, persisted: false }
      : { favourites: stored, persisted: true };
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    has: (favourite) => contains(state.favourites, favouriteKey(favourite)),
    toggle: (favourite) => {
      // Relu juste avant l'écriture : un autre onglet a pu changer la liste depuis.
      const base = latest();
      const key = favouriteKey(favourite);
      const favourites = contains(base.favourites, key)
        ? base.favourites.filter((existing) => favouriteKey(existing) !== key)
        : [...base.favourites, favourite];
      let persisted = base.persisted;
      if (persisted) {
        try {
          storage?.setItem(
            FAVOURITES_STORAGE_KEY,
            JSON.stringify({ version: SCHEMA_VERSION, favourites }),
          );
        } catch {
          // Quota atteint ou stockage bloqué en cours de visite.
          persisted = false;
        }
      }
      publish({ favourites, persisted });
    },
    reload: () => publish(latest()),
  };
}

/** Instance partagée par l'accueil et la page arrêt. */
export const favouritesStore = createFavouritesStore(browserStorage());

if (typeof window !== "undefined") {
  // Déclenché seulement par les autres onglets ; key null : stockage vidé.
  window.addEventListener("storage", (event) => {
    if (event.key === FAVOURITES_STORAGE_KEY || event.key === null) favouritesStore.reload();
  });
}

export function useFavourites(): FavouritesState {
  return useSyncExternalStore(
    favouritesStore.subscribe,
    favouritesStore.getState,
    favouritesStore.getState,
  );
}
