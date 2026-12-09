import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "./App.tsx";
import { createNavigator } from "./router/navigator.ts";

function renderAt(path: string): string {
  const navigator = createNavigator({
    pathname: () => path,
    push: () => {},
    onPopState: () => {},
    scrollToTop: () => {},
    transition: (update) => update(),
  });
  return renderToString(<App navigator={navigator} />);
}

const searchLink = /<a[^>]*href="\/recherche"[^>]*>/;

describe("App", () => {
  it.each(["/", "/recherche", "/ligne/tcar-91", "/arret/tcar-st-tarts", "/inconnu"])(
    "donne accès à la recherche depuis %s",
    (path) => {
      expect(renderAt(path)).toMatch(searchLink);
    },
  );

  it.each(["/", "/recherche", "/ligne/tcar-91", "/inconnu"])(
    "cite la source des données et précise que l'app n'est pas officielle sur %s",
    (path) => {
      const footer = renderAt(path).match(/<footer.*<\/footer>/s)?.[0];
      expect(footer).toContain("Licence Ouverte v2.0");
      expect(footer).toContain("application indépendante");
    },
  );

  it("affiche le nom de l'app, qui ramène à l'accueil", () => {
    expect(renderAt("/ligne/tcar-91")).toMatch(/<a[^>]*href="\/"[^>]*>Rouen Bus<\/a>/);
  });

  it("signale le lien de recherche comme page courante sur l'écran de recherche", () => {
    expect(renderAt("/recherche").match(searchLink)?.[0]).toContain('aria-current="page"');
    expect(renderAt("/").match(searchLink)?.[0]).not.toContain("aria-current");
  });

  it("annonce le chargement d'une page chargée à la demande", () => {
    expect(renderAt("/arret/tcar-st-tarts")).toMatch(
      /role="status"[^>]*><span class="visually-hidden">Chargement…</,
    );
  });

  it("affiche l'accueil à la racine", () => {
    expect(renderAt("/")).toContain("Horaires du réseau Astuce");
  });

  it("explique sur l'accueil comment ajouter un favori tant qu'il n'y en a aucun", () => {
    expect(renderAt("/")).toContain("Ajoutez un arrêt ou un sens en favori avec l&#x27;étoile");
  });

  it("affiche sur l'écran de recherche un champ dans un repère de recherche et annonce le chargement", () => {
    const html = renderAt("/recherche");
    expect(html).toMatch(/<search>.*<input[^>]*type="search"/s);
    expect(html).toMatch(/role="status"[^>]*>Chargement des lignes et des arrêts…</);
  });

  it("affiche une page introuvable pour une URL inconnue, avec des liens vers l'accueil et la recherche", () => {
    const html = renderAt("/inconnu");
    expect(html).toMatch(/<h1[^>]*>Page introuvable<\/h1>/);
    const main = html.slice(html.indexOf("<main"));
    expect(main).toMatch(/<a[^>]*href="\/"[^>]*>Revenir à l&#x27;accueil<\/a>/);
    expect(main).toMatch(/<a[^>]*href="\/recherche"[^>]*>Rechercher une ligne ou un arrêt<\/a>/);
  });

  it("propose sur l'accueil sans favori d'aller chercher un arrêt", () => {
    const html = renderAt("/");
    const main = html.slice(html.indexOf("<main"));
    expect(main).toMatch(/<a[^>]*href="\/recherche"[^>]*>Rechercher un arrêt<\/a>/);
  });

  it.each(["/", "/recherche", "/ligne/tcar-91", "/arret/tcar-st-tarts", "/inconnu"])(
    "commence %s par un lien d'évitement vers le contenu principal",
    (path) => {
      const html = renderAt(path);
      const firstFocusable = html.match(/<(a|button|input)\b[^>]*>[^<]*/)?.[0];
      expect(firstFocusable).toMatch(/^<a[^>]*href="#contenu"[^>]*>Aller au contenu$/);
      expect(html).toMatch(
        /<main[^>]*id="contenu"[^>]*tabindex="-1"|<main[^>]*tabindex="-1"[^>]*id="contenu"/,
      );
    },
  );
});
