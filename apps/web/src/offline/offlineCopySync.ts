// Chargé à la demande par startOfflineCopy.ts, après le premier affichage : hors du JS initial.
import { favouritesStore } from "../favourites/favouritesStore.ts";
import {
  requestPersistentStorage,
  serialized,
  syncOfflineCopy,
  withSyncLock,
} from "./offlineCopy.ts";

/**
 * Synchronise la copie hors ligne maintenant, au retour du réseau, quand la page redevient
 * visible et à chaque changement de favoris.
 */
export function startOfflineCopySync(): void {
  const sync = serialized(async () => {
    if (!navigator.onLine) return;
    // Favoris lus une fois le verrou obtenu : un autre onglet a pu les changer pendant l'attente.
    await withSyncLock(navigator.locks, () =>
      syncOfflineCopy(favouritesStore.getState().favourites, {
        caches: window.caches,
        fetch: (url) => fetch(url),
      }),
    );
  });
  sync();
  window.addEventListener("online", sync);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") sync();
  });
  favouritesStore.subscribe(sync);
  requestPersistentStorage({
    standalone: window.matchMedia("(display-mode: standalone)").matches,
    storage: navigator.storage,
  }).catch(() => {});
}
