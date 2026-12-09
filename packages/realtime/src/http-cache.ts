// Le lecteur garde les flux 20 s par instance : le CDN aligne sa durée de cache dessus.
export const LIVE_CACHE_CONTROL = "public, s-maxage=20, stale-while-revalidate=40";
// Sans stale-while-revalidate : le retour d'un flux en panne ou à jour doit se voir vite.
export const DEGRADED_CACHE_CONTROL = "public, s-maxage=10";
export const NOT_FOUND_CACHE_CONTROL = "public, s-maxage=300";

/**
 * Charge une donnée une fois par instance, à la première demande. Un échec ne reste pas en
 * cache : la demande suivante relance le chargement.
 */
export function loadOnce<T>(load: () => Promise<T>): () => Promise<T> {
  let loaded: Promise<T> | null = null;
  return () => {
    loaded ??= load().catch((error: unknown) => {
      loaded = null;
      throw error;
    });
    return loaded;
  };
}
