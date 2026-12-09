// Partagé par la page, qui remplit la copie hors ligne, et le service worker, qui la sert.
// Pas de DOM ici : ce module est compilé dans /sw.js.

/** Distinct de `rouen-bus-shell-` : l'activation du service worker ne touche pas à la copie. */
export const OFFLINE_COPY_PREFIX = "rouen-bus-offline-copy-";

/**
 * Cache à part qui nomme la copie active. Écrit en dernier par la synchronisation : une copie
 * incomplète ou pas encore supprimée n'est jamais servie.
 */
export const ACTIVE_POINTER_CACHE = "rouen-bus-offline-pointer";
export const ACTIVE_POINTER_URL = "/__active";

/** Une copie par date des données : `generatedAt` de `meta.json`. */
export function offlineCopyCacheName(generatedAt: string): string {
  return `${OFFLINE_COPY_PREFIX}${generatedAt}`;
}

export function isOfflineCopy(cacheName: string): boolean {
  return cacheName.startsWith(OFFLINE_COPY_PREFIX);
}

export type CopyStorageReader = {
  has(cacheName: string): Promise<boolean>;
  open(cacheName: string): Promise<Pick<Cache, "match">>;
};

/** Nom de la copie active, undefined sans copie complète. */
export async function activeOfflineCopy(storage: CopyStorageReader): Promise<string | undefined> {
  // open créerait le cache : has d'abord.
  if (!(await storage.has(ACTIVE_POINTER_CACHE))) return undefined;
  const pointer = await (await storage.open(ACTIVE_POINTER_CACHE)).match(ACTIVE_POINTER_URL);
  const name = pointer ? await pointer.text() : "";
  return isOfflineCopy(name) && (await storage.has(name)) ? name : undefined;
}

export async function matchOfflineCopy(
  storage: CopyStorageReader,
  request: Request,
): Promise<Response | undefined> {
  const name = await activeOfflineCopy(storage);
  if (name === undefined) return undefined;
  const cache = await storage.open(name);
  // Même raison que le précache (sw/shell.ts) : `Vary: Origin` de vite preview.
  return cache.match(request, { ignoreVary: true });
}
