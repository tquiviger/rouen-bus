import type { Line, SearchIndex, ServiceDates, StopDepartures } from "@rouen-bus/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createNavigator } from "../router/navigator.ts";
import { RouterProvider } from "../router/Router.tsx";
import fixture from "../stop/stopBoard.fixture.json" with { type: "json" };
import { createStopBoard } from "../stop/stopBoard.ts";
import { FavouritesList } from "./FavouritesSection.tsx";
import type { DirectionFavourite, StopFavourite } from "./favouritesStore.ts";
import { homeFavourites } from "./homeFavourites.ts";

const lines = fixture.lines as Line[];
const departures = fixture.stops.theatre as unknown as StopDepartures;
const index: SearchIndex = {
  lines,
  stopAreas: [
    {
      id: "tcar-st-tarts",
      name: "Théâtre des Arts",
      commune: "Rouen",
      lines: [0],
      lat: 49.43902,
      lon: 1.08881,
    },
  ],
};
const now = new Date("2026-12-11T07:00:00Z");
const stopAreas = new Map([
  [
    "tcar-st-tarts",
    {
      status: "ready" as const,
      departures,
      board: createStopBoard({
        departures,
        serviceDates: fixture.serviceDates as ServiceDates,
        lines,
      })(now),
      realtime: "pending" as const,
    },
  ],
]);
const theatre: StopFavourite = {
  kind: "stop",
  stopAreaId: "tcar-st-tarts",
  stopName: "Théâtre des Arts",
};
const metro: DirectionFavourite = {
  kind: "direction",
  stopAreaId: "tcar-st-tarts",
  stopName: "Théâtre des Arts",
  lineId: "tcar-90",
  lineName: "Métro",
  direction: 1,
  label: "Boulingrin",
};

function render(
  favourites: (StopFavourite | DirectionFavourite)[],
  areas: Parameters<typeof homeFavourites>[0]["stopAreas"] = stopAreas,
): string {
  const navigator = createNavigator({
    pathname: () => "/",
    push: () => {},
    onPopState: () => {},
    scrollToTop: () => {},
    transition: (update) => update(),
  });
  const view = homeFavourites({ favourites, index, indexFailure: null, stopAreas: areas });
  return renderToStaticMarkup(
    <RouterProvider navigator={navigator}>
      <FavouritesList view={view} now={now} onRetry={() => {}} />
    </RouterProvider>,
  )
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replaceAll("&lt;", "<")
    .replaceAll("&#x27;", "'");
}

describe("favoris de l'accueil", () => {
  it("affiche un sens favori avec sa ligne, sa direction, son arrêt et ses passages", () => {
    expect(render([metro])).toContain(
      "Sens favoris Ligne Métro → vers Boulingrin Théâtre des Arts < 1 min 3 min 7 min",
    );
  });

  it("affiche un arrêt favori avec ses passages toutes lignes", () => {
    expect(render([theatre])).toContain(
      "Arrêts favoris Théâtre des Arts , Rouen Ligne Métro Boulingrin < 1 min Horaire théorique Ligne T1",
    );
  });

  it("propose de relancer un favori dont le chargement a échoué", () => {
    const failed = new Map([["tcar-st-tarts", { status: "error", failure: "network" } as const]]);
    expect(render([theatre], failed)).toContain(
      "Théâtre des Arts Connexion indisponible. Vérifiez votre accès à internet. Réessayer Théâtre des Arts",
    );
  });

  it("résume pour les lecteurs d'écran l'échec de tous les favoris, et seulement alors", () => {
    const failed = new Map([["tcar-st-tarts", { status: "error", failure: "network" } as const]]);
    expect(render([theatre, metro], failed)).toContain(
      "Vos favoris n'ont pas pu être chargés. Connexion indisponible.",
    );
    expect(render([theatre, metro])).not.toContain("Vos favoris n'ont pas pu être chargés.");
  });

  it("propose de retirer un favori devenu indisponible", () => {
    const text = render([{ ...theatre, stopAreaId: "tcar-st-ancien", stopName: "Ancien arrêt" }]);
    expect(text).toContain(
      "Ancien arrêt Indisponible : cet arrêt ou ce sens n'existe plus. Retirer Ancien arrêt des favoris",
    );
  });
});
