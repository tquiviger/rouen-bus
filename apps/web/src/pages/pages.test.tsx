import type { Line, LineDetails, SearchIndex } from "@rouen-bus/core";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import metro from "../line/metro.fixture.json" with { type: "json" };
import { createNavigator } from "../router/navigator.ts";
import { RouterProvider } from "../router/Router.tsx";
import searchIndex from "../search/searchIndex.fixture.json" with { type: "json" };
import LinePage, { LineView } from "./LinePage.tsx";
import StopPage from "./StopPage.tsx";

function withRouter(page: ReactNode): string {
  const navigator = createNavigator({
    pathname: () => "/ligne/tcar-90",
    push: () => {},
    onPopState: () => {},
    scrollToTop: () => {},
    transition: (update) => update(),
  });
  return renderToString(<RouterProvider navigator={navigator}>{page}</RouterProvider>);
}

const linesById = new Map<string, Line>(
  (searchIndex as unknown as SearchIndex).lines.map((line) => [line.id, line]),
);
const links = (html: string) => [...html.matchAll(/<a[^>]*href="([^"]+)"/g)].map((m) => m[1]);

describe("page ligne", () => {
  it("affiche le chargement avant l'arrivée des données", () => {
    expect(renderToString(<LinePage lineId="tcar-90" />)).toContain("Chargement");
  });

  it("titre l'écran avec la pastille et le nom long de la ligne", () => {
    const html = withRouter(
      <LineView details={metro as unknown as LineDetails} linesById={linesById} />,
    );
    const heading = html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1] ?? "";
    expect(heading).toMatch(/Ligne <\/span>Métro/);
    expect(heading).toContain("Boulingrin &lt;&gt; Georges Braque / Technopôle");
  });

  it("montre le premier sens, ses arrêts et leurs correspondances", () => {
    const html = withRouter(
      <LineView details={metro as unknown as LineDetails} linesById={linesById} />,
    );
    expect(html).toMatch(/De<\/dt><dd[^>]*>Boulingrin</);
    expect(html).toMatch(/Vers<\/dt><dd[^>]*>Technopôle ou Georges Braque</);
    expect(html).toContain("Inverser le sens");
    const hrefs = links(html);
    expect(hrefs[0]).toBe("/arret/tcar-st-bouli");
    expect(hrefs).toContain("/ligne/tcar-91");
    expect(hrefs.filter((href) => href?.startsWith("/arret/"))).toHaveLength(31);
  });
});

describe("coquille de la page arrêt", () => {
  it("reçoit l'identifiant de la zone d'arrêt", () => {
    expect(renderToString(<StopPage stopAreaId="tcar-st-tarts" />)).toContain("tcar-st-tarts");
  });
});
