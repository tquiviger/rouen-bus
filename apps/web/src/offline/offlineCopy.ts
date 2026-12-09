import {
  DATA_BASE_URL,
  DATA_META_FILE,
  type DataMeta,
  lineDetailsFile,
  SEARCH_INDEX_FILE,
  SERVICE_DATES_FILE,
  stopDeparturesFile,
} from "@rouen-bus/core";
import type { Favourite } from "../favourites/favouritesStore.ts";
import { OFFLINE_COPY_HEADER } from "../sw/networkFirst.ts";
import {
  ACTIVE_POINTER_CACHE,
  ACTIVE_POINTER_URL,
  activeOfflineCopy,
  isOfflineCopy,
  offlineCopyCacheName,
} from "./copyCaches.ts";

const dataUrl = (file: string) => `${DATA_BASE_URL}/${file}`;

export const META_URL = dataUrl(DATA_META_FILE);

/**
 * Fichiers de la copie hors ligne : de quoi ouvrir l'app et chercher, puis les départs de chaque
 * zone d'arrêt citée par un favori et la ligne de chaque favori par sens. Triés, sans doublon.
 */
export function offlineCopyUrls(favourites: readonly Favourite[]): string[] {
  const urls = new Set([META_URL, dataUrl(SEARCH_INDEX_FILE), dataUrl(SERVICE_DATES_FILE)]);
  for (const favourite of favourites) {
    urls.add(dataUrl(stopDeparturesFile(favourite.stopAreaId)));
    if (favourite.kind === "direction") urls.add(dataUrl(lineDetailsFile(favourite.lineId)));
  }
  return [...urls].sort();
}

export type CopyCache = Pick<Cache, "put" | "delete" | "keys" | "match">;

export type CopyStorage = {
  keys(): Promise<string[]>;
  has(cacheName: string): Promise<boolean>;
  open(cacheName: string): Promise<CopyCache>;
  delete(cacheName: string): Promise<boolean>;
};

export type SyncDeps = {
  readonly caches: CopyStorage;
  /** Passe par le service worker : une réponse venue de la copie y porte OFFLINE_COPY_HEADER. */
  readonly fetch: (url: string) => Promise<Response>;
};

export type SyncOutcome =
  /** meta.json illisible sur le réseau : rien n'est touché. */
  | { status: "unavailable" }
  /** Échec, quota dépassé ou déploiement en cours de route : la copie active reste servie. */
  | { status: "failed"; error: unknown }
  | { status: "synced"; cacheName: string; added: number; removed: number };

/** Fichier d'un favori absent du réseau courant : zone d'arrêt ou ligne disparue. */
class MissingFile {}

/** Nouvelle date des données publiée pendant la synchronisation. */
class DataChanged extends Error {}

/** Seuls les fichiers des favoris peuvent manquer ; les fichiers de base sont indispensables. */
const isFavouriteFile = (url: string) =>
  url.startsWith(`${DATA_BASE_URL}/departures/`) || url.startsWith(`${DATA_BASE_URL}/lines/`);

/** Seule une réponse du réseau entre dans la copie : jamais la copie recopiée sur elle-même. */
async function fromNetwork(fetch: SyncDeps["fetch"], url: string): Promise<Response> {
  const response = await fetch(url);
  if (response.headers.has(OFFLINE_COPY_HEADER)) throw new Error(`${url} : copie hors ligne`);
  if (response.status === 404 && isFavouriteFile(url)) throw new MissingFile();
  if (!response.ok) throw new Error(`${url} : HTTP ${response.status}`);
  return response;
}

/** meta.json du réseau et sa date des données, null s'il est illisible. */
async function readMeta(
  fetch: SyncDeps["fetch"],
): Promise<{ response: Response; generatedAt: string } | null> {
  try {
    const response = await fromNetwork(fetch, META_URL);
    const { generatedAt } = (await response.clone().json()) as Partial<DataMeta>;
    return typeof generatedAt === "string" ? { response, generatedAt } : null;
  } catch {
    return null;
  }
}

const pathOf = (request: Request) => new URL(request.url).pathname;

async function writeActivePointer(caches: CopyStorage, cacheName: string): Promise<void> {
  const pointer = await caches.open(ACTIVE_POINTER_CACHE);
  await pointer.put(ACTIVE_POINTER_URL, new Response(cacheName));
}

/**
 * Aligne la copie hors ligne sur les favoris, dans le cache de la date des données courante :
 * retire les fichiers des favoris retirés, ajoute les manquants, `meta.json` en dernier. Puis
 * rend ce cache actif (pointeur lu par le service worker) et supprime les autres copies.
 * Un échec supprime le cache rempli s'il n'est pas actif : la copie active reste entière.
 * À lancer sous `withSyncLock` : deux onglets ne remplissent jamais la copie en même temps.
 */
export async function syncOfflineCopy(
  favourites: readonly Favourite[],
  { caches, fetch }: SyncDeps,
): Promise<SyncOutcome> {
  const meta = await readMeta(fetch);
  if (meta === null) return { status: "unavailable" };
  const cacheName = offlineCopyCacheName(meta.generatedAt);
  const active = await activeOfflineCopy(caches);
  const wanted = offlineCopyUrls(favourites);

  const addedUrls: string[] = [];
  let removed = 0;
  let cache: CopyCache | undefined;
  try {
    cache = await caches.open(cacheName);
    const present = new Set((await cache.keys()).map(pathOf));
    // Retirer d'abord : la place libérée sert aux ajouts.
    for (const url of present) {
      if (!wanted.includes(url)) {
        await cache.delete(url);
        removed++;
      }
    }
    const missing = wanted.filter((url) => !present.has(url) && url !== META_URL);
    for (const url of missing) {
      let response: Response;
      try {
        response = await fromNetwork(fetch, url);
      } catch (error) {
        if (error instanceof MissingFile) continue;
        throw error;
      }
      await cache.put(url, response);
      addedUrls.push(url);
    }
    const after = await readMeta(fetch);
    if (after?.generatedAt !== meta.generatedAt) throw new DataChanged(META_URL);
    // meta.json en dernier : une copie qui l'a est complète.
    if (!present.has(META_URL)) {
      await cache.put(META_URL, meta.response);
      addedUrls.push(META_URL);
    }
    if (active !== cacheName) await writeActivePointer(caches, cacheName);
  } catch (error) {
    if (cacheName !== active) await caches.delete(cacheName);
    else if (error instanceof DataChanged && cache) {
      // Fichiers peut-être d'une autre date : la copie active ne garde que les siens.
      for (const url of addedUrls) await cache.delete(url);
    }
    return { status: "failed", error };
  }
  for (const name of await caches.keys()) {
    if (isOfflineCopy(name) && name !== cacheName) await caches.delete(name);
  }
  return { status: "synced", cacheName, added: addedUrls.length, removed };
}

export const SYNC_LOCK_NAME = "rouen-bus-offline-sync";

/** Verrou partagé entre onglets (Web Locks) ; sans lui, `run` part directement. */
export function withSyncLock<T>(
  locks: { request(name: string, callback: () => Promise<T>): Promise<T> } | undefined,
  run: () => Promise<T>,
): Promise<T> {
  return locks ? locks.request(SYNC_LOCK_NAME, run) : run();
}

/**
 * Lance `run`, une seule exécution à la fois. Une demande pendant une exécution en relance une
 * seule après elle, qui verra les favoris les plus récents.
 */
export function serialized(run: () => Promise<unknown>): () => void {
  let running = false;
  let pending = false;
  const start = () => {
    running = true;
    pending = false;
    run()
      .catch(() => {})
      .finally(() => {
        running = false;
        if (pending) start();
      });
  };
  return () => {
    if (running) pending = true;
    else start();
  };
}

export type PersistenceEnv = {
  /** `display-mode: standalone` : app installée. */
  readonly standalone: boolean;
  readonly storage: Pick<StorageManager, "persisted" | "persist"> | undefined;
};

/**
 * Stockage persistant demandé seulement pour l'app installée : dans un onglet, Firefox ouvrirait
 * une demande d'autorisation.
 */
export async function requestPersistentStorage(env: PersistenceEnv): Promise<void> {
  if (!env.standalone || !env.storage) return;
  if (await env.storage.persisted()) return;
  await env.storage.persist();
}
