import styles from "../pages/Page.module.css";
import type { FavouritesState } from "./favouritesStore.ts";

/** Mention discrète, seulement une fois qu'un favori a été ajouté sans pouvoir être conservé. */
export function StorageNotice({ state }: { state: FavouritesState }) {
  if (state.persisted || state.favourites.length === 0) return null;
  return (
    <p className={styles.storageNotice}>
      Favoris gardés pendant cette visite seulement : le stockage local du navigateur est
      indisponible.
    </p>
  );
}
