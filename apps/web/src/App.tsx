import { lazy, Suspense } from "react";
import { LineSkeleton, RowsSkeleton, StopSkeleton } from "./components/Skeleton.tsx";
import { AppShell } from "./layout/AppShell.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { NotFoundPage } from "./pages/NotFoundPage.tsx";
import { Page } from "./pages/Page.tsx";
import { SearchPage } from "./pages/SearchPage.tsx";
import type { Navigator } from "./router/navigator.ts";
import { RouterProvider, useRoute } from "./router/Router.tsx";

// Chargées à la demande pour garder le JS initial sous le budget de #27.
const LinePage = lazy(() => import("./pages/LinePage.tsx"));
const StopPage = lazy(() => import("./pages/StopPage.tsx"));
const NearbyPage = lazy(() => import("./pages/NearbyPage.tsx"));

export function App({ navigator }: { navigator: Navigator }) {
  return (
    <RouterProvider navigator={navigator}>
      <AppShell>
        <CurrentPage />
      </AppShell>
    </RouterProvider>
  );
}

function CurrentPage() {
  const route = useRoute();
  switch (route.name) {
    case "home":
      return <HomePage />;
    case "search":
      return <SearchPage />;
    case "nearby":
      return (
        <Suspense
          fallback={
            <Page title="Arrêts à proximité">
              <RowsSkeleton rows={3} />
            </Page>
          }
        >
          <NearbyPage />
        </Suspense>
      );
    case "line":
      return (
        <Suspense fallback={<LineSkeleton />}>
          <LinePage key={route.lineId} lineId={route.lineId} />
        </Suspense>
      );
    case "stop":
      return (
        <Suspense fallback={<StopSkeleton />}>
          <StopPage key={route.stopAreaId} stopAreaId={route.stopAreaId} />
        </Suspense>
      );
    case "notFound":
      return <NotFoundPage />;
  }
}
