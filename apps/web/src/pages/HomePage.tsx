import { lazy, Suspense } from "react";
import { CardsSkeleton } from "../components/Skeleton.tsx";
import { EmptyState } from "../components/States.tsx";
import { useFavourites } from "../favourites/favouritesStore.ts";
import { Link } from "../router/Router.tsx";
import styles from "./Page.module.css";
import { Page } from "./Page.tsx";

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
        <EmptyState
          action={
            <Link to={{ name: "search" }} className={styles.link}>
              Rechercher un arrêt
            </Link>
          }
        >
          Ajoutez un arrêt ou un sens en favori avec l'étoile de sa page pour retrouver ici ses
          prochains passages.
        </EmptyState>
      ) : (
        <Suspense fallback={<CardsSkeleton cards={favourites.length} />}>
          <FavouritesSection />
        </Suspense>
      )}
    </Page>
  );
}
