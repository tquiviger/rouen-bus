import type { SearchIndex } from "@rouen-bus/core";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LocatorState, UserPosition } from "../nearby/locator.ts";
import { type NearbyView, nearbyView } from "../nearby/nearbyView.ts";
import { createNavigator } from "../router/navigator.ts";
import { RouterProvider } from "../router/Router.tsx";
import searchIndex from "../search/searchIndex.fixture.json" with { type: "json" };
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
const screen = (view: NearbyView) =>
  withRouter(<NearbyScreen view={view} onLocate={noop} onRetryIndex={noop} />);
const links = (html: string) => [...html.matchAll(/<a[^>]*href="([^"]+)"/g)].map((m) => m[1]);
const buttons = (html: string) =>
  [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1]);
const liveText = (html: string) => html.match(/role="status"[^>]*>([^<]*)</)?.[1];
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

  it("liste les arrêts proches avec leur commune, leur distance et leurs lignes", () => {
    const html = screen(results(at(49.43902, 1.08881)));
    expect(html).toContain("Arrêts à moins de 1 km");
    expect(html).toContain("à vol d&#x27;oiseau");
    expect(html).toMatch(/tabindex="-1"[^>]*>Arrêts à moins de 1 km</);
    expect(links(html)[0]).toBe("/arret/tcar-st-tarts");
    expect(html).toMatch(
      /Théâtre des Arts<\/span><span[^>]*><span class="visually-hidden">, <\/span>Rouen/,
    );
    expect(html).toMatch(/<span class="visually-hidden">, à <\/span>\d+ m/);
    expect(html).toContain('<span class="visually-hidden">Ligne </span>Métro');
    expect(liveText(html)).toMatch(/arrêts à moins de 1 km\.$/);
    expect(buttons(html)).toEqual(["Actualiser ma position"]);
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
    expect(html).toContain("Vous semblez hors du réseau Astuce.");
    expect(links(html)).toEqual(["/recherche"]);
  });

  it("renvoie vers la recherche après un refus, et propose de réessayer une fois réautorisée", () => {
    const html = screen({ kind: "denied" });
    expect(links(html)).toEqual(["/recherche"]);
    expect(buttons(html)).toEqual(["Réessayer"]);
  });

  it("propose de réessayer une position introuvable", () => {
    expect(buttons(screen({ kind: "failed" }))).toEqual(["Réessayer"]);
  });

  it("garde la liste pendant l'actualisation de la position", () => {
    const html = screen(withIndex({ status: "locating", position: rouen }));
    expect(links(html)[0]).toBe("/arret/tcar-st-tarts");
    expect(html).toContain("Recherche de votre position…");
    expect(buttons(html)).toEqual([]);
  });

  it("garde la dernière liste quand l'actualisation échoue, avec l'erreur à côté", () => {
    const failed = screen(withIndex({ status: "timeout", position: rouen }));
    expect(links(failed)[0]).toBe("/arret/tcar-st-tarts");
    expect(failed).toContain("Votre position est introuvable.");
    expect(buttons(failed)).toEqual(["Réessayer"]);

    const denied = screen(withIndex({ status: "denied", position: rouen }));
    expect(links(denied)[0]).toBe("/arret/tcar-st-tarts");
    expect(denied).toContain("La géolocalisation est refusée.");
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
