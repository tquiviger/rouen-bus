import type { Line, SearchIndex, ServiceDates, StopDepartures } from "@rouen-bus/core";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LocatorState, UserPosition } from "../nearby/locator.ts";
import { type NearbyView, nearbyView } from "../nearby/nearbyView.ts";
import { createNavigator } from "../router/navigator.ts";
import { RouterProvider } from "../router/Router.tsx";
import searchIndex from "../search/searchIndex.fixture.json" with { type: "json" };
import type { RealtimeDisplayStatus } from "../stop/realtimeDisplay.ts";
import type { StopAreaState } from "../stop/stopAreaFeeds.ts";
import board from "../stop/stopBoard.fixture.json" with { type: "json" };
import { createStopBoard } from "../stop/stopBoard.ts";
import { HomePage } from "./HomePage.tsx";
import { NearbyScreen } from "./NearbyPage.tsx";

function withRouter(page: ReactNode): string {
  const navigator = createNavigator({
    pathname: () => "/a-proximite",
    push: () => {},
    onPopState: () => {},
    scrollToTop: () => {},
    transition: (update) => update(),
  });
  return renderToString(<RouterProvider navigator={navigator}>{page}</RouterProvider>);
}

const noop = () => {};
const now = new Date("2026-12-11T07:00:00Z");
const screen = (
  view: NearbyView,
  stopAreas: ReadonlyMap<string, StopAreaState> = new Map(),
  at: Date = now,
) =>
  withRouter(
    <NearbyScreen
      view={view}
      stopAreas={stopAreas}
      now={at}
      onLocate={noop}
      onRetryIndex={noop}
      onRetryDepartures={noop}
    />,
  );
const theatreDepartures = board.stops.theatre as unknown as StopDepartures;
const theatreReady = (at: Date, realtime: RealtimeDisplayStatus): StopAreaState => ({
  status: "ready",
  departures: theatreDepartures,
  board: createStopBoard({
    departures: theatreDepartures,
    serviceDates: board.serviceDates as ServiceDates,
    lines: board.lines as Line[],
  })(at),
  realtime,
});
const links = (html: string) => [...html.matchAll(/<a[^>]*href="([^"]+)"/g)].map((m) => m[1]);
const buttons = (html: string) =>
  [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1]);
const liveText = (html: string) => html.match(/role="status"[^>]*>([^<]*)</)?.[1];
const alertText = (html: string) => html.match(/role="alert"[^>]*>([^<]*)</)?.[1];
const at = (lat: number, lon: number): UserPosition => ({ lat, lon, accuracy: 10 });
const withIndex = (state: LocatorState) =>
  nearbyView(state, {
    status: "ready",
    index: searchIndex as unknown as SearchIndex,
    search: () => [],
  });
const results = (position: UserPosition) =>
  withIndex({ status: "located", position, refreshed: false });
const rouen = at(49.43902, 1.08881);

describe("écran des arrêts à proximité", () => {
  it("explique l'usage de la position avant le bouton qui la demande", () => {
    const html = screen({ kind: "prompt" });
    expect(html).toContain("Elle reste sur votre appareil.");
    expect(buttons(html)).toEqual(["Utiliser ma position"]);
  });

  it("annonce la recherche de la position", () => {
    expect(liveText(screen({ kind: "locating" }))).toBe("Recherche de votre position…");
  });

  it("liste les arrêts proches avec leur commune et leur distance, dans le lien", () => {
    const html = screen(results(at(49.43902, 1.08881)));
    expect(html).toContain("Arrêts à moins de 1 km");
    expect(html).toContain("à vol d&#x27;oiseau");
    expect(html).toMatch(/tabindex="-1"[^>]*>Arrêts à moins de 1 km</);
    expect(links(html)[0]).toBe("/arret/tcar-st-tarts");
    expect(html).toMatch(
      /<a[^>]*>[\s\S]*?Théâtre des Arts<\/span><span[^>]*><span class="visually-hidden">, <\/span>Rouen<\/span><span[^>]*><span class="visually-hidden">, à <\/span>\d+ m<\/span><\/a>/,
    );
    expect(liveText(html)).toMatch(/arrêts à moins de 1 km\.$/);
    expect(buttons(html)).toEqual(["Actualiser ma position"]);
  });

  it("montre les quatre prochains passages de chaque arrêt, avec le temps réel", () => {
    const view = results(at(49.43902, 1.08881));
    const html = screen(view, new Map([["tcar-st-tarts", theatreReady(now, "live")]]));
    const start = html.indexOf("/arret/tcar-st-tarts");
    const theatreCard = html.slice(start, html.indexOf("/arret/", start + 1));
    expect(theatreCard.match(/Horaire théorique|Temps réel/g)).toHaveLength(4);
    expect(theatreCard).toContain('<span class="visually-hidden">Ligne </span>');
    expect(html).toContain("Les horaires sans icône sont théoriques.");
  });

  it("nomme la relance d'une carte en erreur d'après ce qu'elle fait : relancer tous les horaires", () => {
    const view = results(at(49.43902, 1.08881));
    const html = screen(view, new Map([["tcar-st-tarts", { status: "error", failure: "server" }]]));
    const retry = buttons(html).find((label) => label?.startsWith("Réessayer"));
    expect(retry?.replace(/<[^>]+>/g, "")).toBe("Réessayer le chargement des horaires");
  });

  it("n'annonce pas le rafraîchissement des passages", () => {
    const view = results(at(49.43902, 1.08881));
    const later = new Date(now.getTime() + 30_000);
    const loading = screen(view);
    const refreshed = screen(
      view,
      new Map([["tcar-st-tarts", theatreReady(later, "live")]]),
      later,
    );
    expect(liveText(refreshed)).toBe(liveText(loading));
    expect(refreshed).not.toMatch(/role="alert"/);
  });

  it("montre l'arrêt le plus proche quand aucun n'est à moins de 1 km", () => {
    // Champ au nord de Rouen, à quelques kilomètres des arrêts de l'extrait.
    const view = results(at(49.47, 1.09));
    if (view.kind !== "results" || view.nearby.kind !== "nearest") {
      throw new Error(`Position de test à revoir : ${JSON.stringify(view)}`);
    }
    const html = screen(view);
    expect(html).toContain("Aucun arrêt à moins de 1 km. Le plus proche :");
    expect(links(html)).toHaveLength(1);
  });

  it("dit à l'usager éloigné qu'il semble hors du réseau, avec un lien vers la recherche", () => {
    const html = screen(results(at(48.8566, 2.3522)));
    expect(html).toContain("Vous semblez hors du réseau Astuce : aucun arrêt à moins de 5 km.");
    // Cible du focus après la localisation, comme le titre de la liste.
    expect(html).toMatch(/tabindex="-1"[^>]*>Hors du réseau</);
    expect(links(html)).toEqual(["/recherche"]);
    expect(buttons(html)).toEqual(["Actualiser ma position"]);
  });

  it("explique comment lever un refus sur chaque appareil, puis réessayer", () => {
    const html = screen({ kind: "failed", error: "denied", alert: true });
    expect(html).toContain("La géolocalisation est refusée pour ce site.");
    expect(html.match(/<li>Sur (iPhone|Android|ordinateur) :/g)).toHaveLength(3);
    expect(buttons(html)).toEqual(["Réessayer"]);
    expect(links(html)).toEqual(["/recherche"]);
  });

  it.each([
    ["unavailable", "Vérifiez que sa localisation est activée"],
    ["timeout", "a pris trop de temps"],
  ] as const)("distingue la position « %s », avec Réessayer et la recherche", (error, message) => {
    const html = screen({ kind: "failed", error, alert: true });
    expect(html).toContain(message);
    expect(html).not.toContain("<li>");
    expect(buttons(html)).toEqual(["Réessayer"]);
    expect(links(html)).toEqual(["/recherche"]);
  });

  it("annonce par une alerte l'échec qui suit un geste de l'usager, poliment sinon", () => {
    const afterTap = screen({ kind: "failed", error: "timeout", alert: true });
    expect(alertText(afterTap)).toBe("Délai de localisation dépassé.");
    expect(liveText(afterTap)).toBe("");

    const onOpen = screen({ kind: "failed", error: "denied", alert: false });
    expect(onOpen).not.toMatch(/role="alert"/);
    expect(liveText(onOpen)).toBe("Géolocalisation refusée.");
  });

  it.each([
    ["insecure", "connexion sécurisée"],
    ["missing", "Votre navigateur ne permet pas la géolocalisation."],
  ] as const)(
    "explique l'écran ouvert sans géolocalisation (%s), sans bouton",
    (reason, message) => {
      const html = screen({ kind: "unsupported", reason });
      expect(html).toContain(message);
      expect(buttons(html)).toEqual([]);
      expect(links(html)).toEqual(["/recherche"]);
      expect(html).not.toMatch(/role="alert"/);
    },
  );

  it("signale une position approximative avant les arrêts", () => {
    const html = screen(results({ ...rouen, accuracy: 450 }));
    const title = html.indexOf("Arrêts à moins de 1 km</h2>");
    const notice = html.indexOf("Position approximative, à 500 m près.", title);
    expect(title).toBeGreaterThan(0);
    expect(notice).toBeGreaterThan(title);
    expect(notice).toBeLessThan(html.indexOf("/arret/"));
    expect(screen(results(rouen))).not.toContain("approximative");
  });

  it("met la liste en doute quand l'incertitude dépasse le rayon de 1 km", () => {
    const html = screen(results({ ...rouen, accuracy: 2_000 }));
    expect(html).toContain(
      "Position très approximative, à 2 km près. Les arrêts listés peuvent être loin de vous.",
    );
    const outside = screen(results({ ...at(48.8566, 2.3522), accuracy: 20_000 }));
    expect(outside).toContain("Position très approximative, à 20 km près.");
  });

  it("garde la liste pendant l'actualisation de la position", () => {
    const html = screen(withIndex({ status: "locating", position: rouen }));
    expect(links(html)[0]).toBe("/arret/tcar-st-tarts");
    expect(html).toContain("Recherche de votre position…");
    expect(buttons(html)).toEqual([]);
  });

  it("garde la dernière liste quand l'actualisation échoue, avec l'erreur à côté", () => {
    const failed = screen(withIndex({ status: "timeout", position: rouen, requested: true }));
    expect(links(failed)[0]).toBe("/arret/tcar-st-tarts");
    expect(failed).toContain("La recherche de votre position a pris trop de temps.");
    expect(buttons(failed)).toEqual(["Réessayer"]);
    expect(alertText(failed)).toBe("Délai de localisation dépassé.");

    const denied = screen(withIndex({ status: "denied", position: rouen, requested: true }));
    expect(links(denied)[0]).toBe("/arret/tcar-st-tarts");
    expect(denied).toContain("dans les réglages du site de votre navigateur, puis réessayez.");
    expect(denied).not.toContain("<li>Sur iPhone");
    expect(buttons(denied)).toEqual(["Réessayer"]);
  });

  it("affiche l'erreur de l'index comme les autres écrans", () => {
    const html = screen({ kind: "indexError", failure: "network" });
    expect(html).toMatch(/role="alert".*Connexion indisponible\./);
  });
});

describe("point d'entrée de l'accueil", () => {
  it("mène aux arrêts à proximité quand le navigateur peut situer l'usager", () => {
    expect(links(withRouter(<HomePage geolocation />))).toContain("/a-proximite");
  });

  it("n'apparaît pas sans géolocalisation", () => {
    expect(links(withRouter(<HomePage geolocation={false} />))).not.toContain("/a-proximite");
  });
});
