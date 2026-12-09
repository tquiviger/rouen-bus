import { lazy, Suspense } from "react";
import { useFavourites } from "../favourites/favouritesStore.ts";
import styles from "./Page.module.css";
import { Page } from "./Page.tsx";
import { PageLoading } from "./PageLoading.tsx";

// Hors du JS initial (#27) : seuls les visiteurs qui ont des favoris la téléchargent.
const FavouritesSection = lazy(() => import("../favourites/FavouritesSection.tsx"));

export function HomePage() {
  const { favourites } = useFavourites();
  return (
    <Page
      title="Horaires du réseau Astuce"
      subtitle="Prochains passages et grilles horaires des lignes de la Métropole Rouen Normandie."
    >
      {favourites.length === 0 ? (
        <p className={styles.hint}>
          Ajoutez un arrêt ou un sens en favori avec l'étoile de sa page pour retrouver ici ses
          prochains passages.
        </p>
      ) : (
        <Suspense fallback={<PageLoading />}>
          <FavouritesSection />
        </Suspense>
      )}
    </Page>
  );
}
