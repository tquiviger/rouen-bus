import { describe, expect, it } from "vitest";
import {
  createFavouritesStore,
  type DirectionFavourite,
  FAVOURITES_STORAGE_KEY,
  type StopFavourite,
} from "./favouritesStore.ts";

const theatre: StopFavourite = {
  kind: "stop",
  stopAreaId: "tcar-st-tarts",
  stopName: "Théâtre des Arts",
};
const metroToBoulingrin: DirectionFavourite = {
  kind: "direction",
  stopAreaId: "tcar-st-tarts",
  stopName: "Théâtre des Arts",
  lineId: "tcar-90",
  lineName: "Métro",
  direction: 1,
  label: "Boulingrin",
};

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

const failing = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
};

describe("magasin des favoris", () => {
  it("ajoute un favori d'arrêt et un favori par sens, conservés dans le stockage local", () => {
    const storage = memoryStorage();
    const store = createFavouritesStore(storage);

    store.toggle(theatre);
    store.toggle(metroToBoulingrin);

    expect(store.getState()).toEqual({
      favourites: [theatre, metroToBoulingrin],
      persisted: true,
    });
    expect(createFavouritesStore(storage).getState().favourites).toEqual([
      theatre,
      metroToBoulingrin,
    ]);
    expect(JSON.parse(storage.values.get(FAVOURITES_STORAGE_KEY) ?? "")).toMatchObject({
      version: 1,
    });
  });

  it("retire un favori ajouté, sans toucher aux autres", () => {
    const store = createFavouritesStore(memoryStorage());
    store.toggle(theatre);
    store.toggle(metroToBoulingrin);

    store.toggle({ ...theatre, stopName: "Nom changé" });

    expect(store.getState().favourites).toEqual([metroToBoulingrin]);
    expect(store.has(theatre)).toBe(false);
    expect(store.has(metroToBoulingrin)).toBe(true);
  });

  it("distingue les sens d'une même ligne à un même arrêt", () => {
    const store = createFavouritesStore(memoryStorage());
    store.toggle(metroToBoulingrin);

    const otherDirection = { ...metroToBoulingrin, direction: 0 as const, label: "Technopôle" };
    expect(store.has(otherDirection)).toBe(false);
    store.toggle(otherDirection);

    expect(store.getState().favourites).toHaveLength(2);
  });

  it("prévient les abonnés à chaque changement", () => {
    const store = createFavouritesStore(memoryStorage());
    let calls = 0;
    const unsubscribe = store.subscribe(() => calls++);

    store.toggle(theatre);
    unsubscribe();
    store.toggle(theatre);

    expect(calls).toBe(1);
  });

  it("garde les favoris en mémoire pour la visite quand le stockage local est bloqué", () => {
    const store = createFavouritesStore(failing);
    expect(store.getState()).toEqual({ favourites: [], persisted: false });

    store.toggle(theatre);

    expect(store.getState()).toEqual({ favourites: [theatre], persisted: false });
  });

  it("signale un stockage absent ou plein comme non conservé", () => {
    expect(createFavouritesStore(undefined).getState().persisted).toBe(false);

    const full = { getItem: () => null, setItem: failing.setItem };
    const store = createFavouritesStore(full);
    expect(store.getState().persisted).toBe(true);
    store.toggle(theatre);
    expect(store.getState()).toEqual({ favourites: [theatre], persisted: false });
  });

  it.each([
    ["illisible", "{pas du json"],
    ["d'une autre version", JSON.stringify({ version: 2, favourites: [theatre] })],
    ["d'un autre format", JSON.stringify([theatre])],
  ])("ignore une valeur %s, réécrite au prochain changement", (_, value) => {
    const storage = memoryStorage({ [FAVOURITES_STORAGE_KEY]: value });
    const store = createFavouritesStore(storage);
    expect(store.getState()).toEqual({ favourites: [], persisted: true });

    store.toggle(metroToBoulingrin);

    expect(createFavouritesStore(storage).getState().favourites).toEqual([metroToBoulingrin]);
  });

  it("écarte les entrées invalides et garde les autres", () => {
    const storage = memoryStorage({
      [FAVOURITES_STORAGE_KEY]: JSON.stringify({
        version: 1,
        favourites: [
          theatre,
          { kind: "stop" },
          { ...metroToBoulingrin, direction: 3 },
          { ...metroToBoulingrin, lineId: 90 },
          null,
          metroToBoulingrin,
          theatre,
        ],
      }),
    });

    expect(createFavouritesStore(storage).getState().favourites).toEqual([
      theatre,
      metroToBoulingrin,
    ]);
  });

  it("part de la valeur écrite par un autre onglet avant d'ajouter ou de retirer", () => {
    const storage = memoryStorage();
    const firstTab = createFavouritesStore(storage);
    const secondTab = createFavouritesStore(storage);

    firstTab.toggle(theatre);
    secondTab.toggle(metroToBoulingrin);

    expect(secondTab.getState().favourites).toEqual([theatre, metroToBoulingrin]);
    expect(createFavouritesStore(storage).getState().favourites).toEqual([
      theatre,
      metroToBoulingrin,
    ]);
  });

  it("relit le stockage quand un autre onglet le modifie, et prévient les abonnés", () => {
    const storage = memoryStorage();
    const firstTab = createFavouritesStore(storage);
    const secondTab = createFavouritesStore(storage);
    let calls = 0;
    secondTab.subscribe(() => calls++);

    firstTab.toggle(theatre);
    secondTab.reload();

    expect(secondTab.getState().favourites).toEqual([theatre]);
    expect(secondTab.has(theatre)).toBe(true);
    expect(calls).toBe(1);
  });

  it("garde les favoris de la visite quand le stockage devient illisible", () => {
    let blocked = false;
    const storage = memoryStorage();
    const store = createFavouritesStore({
      getItem: (key) => {
        if (blocked) throw new Error("SecurityError");
        return storage.getItem(key);
      },
      setItem: storage.setItem,
    });
    store.toggle(theatre);
    blocked = true;

    store.reload();
    store.toggle(metroToBoulingrin);

    expect(store.getState()).toEqual({
      favourites: [theatre, metroToBoulingrin],
      persisted: false,
    });
  });

  it("accepte un sens sans direction_id", () => {
    const store = createFavouritesStore(memoryStorage());
    const noDirection = { ...metroToBoulingrin, direction: null };

    store.toggle(noDirection);

    expect(store.has(noDirection)).toBe(true);
    expect(store.has(metroToBoulingrin)).toBe(false);
  });
});
