import type { SearchIndex } from "@rouen-bus/core";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createNavigator } from "../router/navigator.ts";
import { RouterProvider } from "../router/Router.tsx";
import { createNetworkSearch } from "./networkSearch.ts";
import { SearchResults } from "./SearchResults.tsx";
import fixture from "./searchIndex.fixture.json" with { type: "json" };

const search = createNetworkSearch(fixture as SearchIndex);

function render(query: string): string {
  const navigator = createNavigator({
    pathname: () => "/recherche",
    push: () => {},
    onPopState: () => {},
    scrollToTop: () => {},
    transition: (update) => update(),
  });
  return renderToString(
    <RouterProvider navigator={navigator}>
      <SearchResults results={search(query)} />
    </RouterProvider>,
  );
}

const links = (html: string) => [...html.matchAll(/<a[^>]*href="([^"]+)"/g)].map((m) => m[1]);

describe("SearchResults", () => {
  it("relie une ligne à sa page", () => {
    expect(links(render("F1"))[0]).toBe("/ligne/tcar-01");
  });

  it("relie une zone d'arrêt à sa page et affiche sa commune et ses lignes", () => {
    const html = render("theatre des arts");
    expect(links(html)).toEqual(["/arret/tcar-st-tarts"]);
    expect(html).toContain("Rouen");
    expect(html).toMatch(/Ligne <\/span>Métro/);
  });

  it("n'affiche que les 30 premiers résultats", () => {
    expect(links(render("m"))).toHaveLength(30);
  });
});
