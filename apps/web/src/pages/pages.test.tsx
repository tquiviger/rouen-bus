import type { Line, LineDetails, SearchIndex } from "@rouen-bus/core";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import metro from "../line/metro.fixture.json" with { type: "json" };
import serviceDates from "../line/serviceDates.fixture.json" with { type: "json" };
import { createNavigator } from "../router/navigator.ts";
import { RouterProvider } from "../router/Router.tsx";
import searchIndex from "../search/searchIndex.fixture.json" with { type: "json" };
import { createSearchIndexLoader } from "../search/searchIndexLoader.ts";
import LinePage, { LineScreen, LineView, TimetablePanel } from "./LinePage.tsx";
import { SearchPage } from "./SearchPage.tsx";
import StopPage, { StopScreenState, stopScreen } from "./StopPage.tsx";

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
const heading = (html: string) => html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1];
const noop = () => {};

describe("états de chargement partagés par les écrans", () => {
  it("dit d'une ligne inconnue qu'elle est introuvable et renvoie vers l'accueil et la recherche", () => {
    const html = withRouter(<LineScreen state={{ status: "notFound" }} onRetry={noop} />);
    expect(heading(html)).toBe("Ligne introuvable");
    expect(links(html)).toEqual(["/", "/recherche"]);
  });

  it("distingue sur la page ligne une coupure de connexion d'une panne du service", () => {
    const offline = withRouter(
      <LineScreen state={{ status: "error", failure: "network" }} onRetry={noop} />,
    );
    const broken = withRouter(
      <LineScreen state={{ status: "error", failure: "server" }} onRetry={noop} />,
    );
    expect(offline).toContain("Connexion indisponible.");
    expect(broken).toContain("Le service ne répond pas.");
    expect(broken).toContain('role="alert"');
  });

  it("montre la silhouette de la page ligne pendant son chargement", () => {
    const html = withRouter(<LineScreen state={{ status: "loading" }} onRetry={noop} />);
    expect(html).toMatch(/role="status"[^>]*><span class="visually-hidden">Chargement…/);
  });

  it("propose de relancer les horaires d'une ligne en échec", () => {
    const html = withRouter(
      <TimetablePanel
        state={{ status: "error", failure: "network" }}
        retry={noop}
        details={metro as unknown as LineDetails}
        directionIndex={0}
        date={null}
        onDateChange={noop}
        scrollMemory={{ current: null }}
        clock={undefined}
      />,
    );
    expect(html).toContain("Connexion indisponible.");
    expect(html).toContain("Réessayer");
  });

  it("dit d'un arrêt inconnu qu'il est introuvable", () => {
    const html = withRouter(<StopScreenState screen={{ status: "notFound" }} onRetry={noop} />);
    expect(heading(html)).toBe("Arrêt introuvable");
    expect(links(html)).toEqual(["/", "/recherche"]);
  });

  it("affiche l'erreur de la page arrêt selon sa cause", () => {
    const html = withRouter(
      <StopScreenState screen={{ status: "error", failure: "network" }} onRetry={noop} />,
    );
    expect(html).toContain("Connexion indisponible.");
  });

  it("invite à suivre un arrêt sans favori pour le consulter hors ligne, sans connexion", () => {
    const network = withRouter(
      <StopScreenState screen={{ status: "error", failure: "network" }} offline onRetry={noop} />,
    );
    expect(network).toMatch(
      /role="alert".*Connexion indisponible\..*Ajoutez cet arrêt à vos favoris pour le consulter hors ligne\./,
    );
  });

  it("n'invite pas à suivre un arrêt déjà en favori, en ligne, ni sur une panne du service", () => {
    const network = { status: "error", failure: "network" } as const;
    const followed = withRouter(
      <StopScreenState screen={network} offline followed onRetry={noop} />,
    );
    const online = withRouter(<StopScreenState screen={network} onRetry={noop} />);
    const server = withRouter(
      <StopScreenState screen={{ status: "error", failure: "server" }} offline onRetry={noop} />,
    );
    expect(followed).not.toContain("Ajoutez cet arrêt");
    expect(online).not.toContain("Ajoutez cet arrêt");
    expect(server).not.toContain("Ajoutez cet arrêt");
  });

  it("propose de relancer la recherche quand l'index n'a pas pu être chargé", async () => {
    const loader = createSearchIndexLoader(() => Promise.reject(new TypeError("Failed to fetch")));
    loader.load();
    await Promise.resolve();
    await Promise.resolve();
    const html = withRouter(<SearchPage loader={loader} />);
    expect(html).toMatch(/role="alert".*Connexion indisponible\./);
    expect(html).toContain("Réessayer");
  });
});

describe("état de la page arrêt", () => {
  const ready = {
    status: "ready" as const,
    index: searchIndex as unknown as SearchIndex,
    search: () => [],
  };
  const data = { status: "ready" } as Parameters<typeof stopScreen>[1];

  it("attend l'index et les départs", () => {
    expect(stopScreen({ status: "loading" }, data, "tcar-st-tarts")).toEqual({ status: "loading" });
    expect(stopScreen(ready, { status: "loading" }, "tcar-st-tarts")).toEqual({
      status: "loading",
    });
  });

  it("tient pour introuvable un arrêt sans fichier de départs ou absent de l'index", () => {
    expect(
      stopScreen({ status: "error", failure: "server" }, { status: "notFound" }, "tcar-st-x"),
    ).toEqual({ status: "notFound" });
    expect(stopScreen(ready, { status: "error", failure: "server" }, "tcar-st-x")).toEqual({
      status: "notFound",
    });
  });

  it("remonte la cause du premier échec", () => {
    expect(
      stopScreen({ status: "error", failure: "network" }, { status: "loading" }, "tcar-st-tarts"),
    ).toEqual({ status: "error", failure: "network" });
    expect(stopScreen(ready, { status: "error", failure: "server" }, "tcar-st-tarts")).toEqual({
      status: "error",
      failure: "server",
    });
  });

  it("est prêt quand l'index connaît l'arrêt et que ses départs sont là", () => {
    expect(stopScreen(ready, data, "tcar-st-tarts")).toEqual({ status: "ready" });
  });
});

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
    expect(hrefs.find((href) => href?.startsWith("/"))).toBe("/arret/tcar-st-bouli");
    expect(hrefs).toContain("/ligne/tcar-91");
    expect(hrefs.filter((href) => href?.startsWith("/arret/"))).toHaveLength(31);
  });

  it("permet de sauter la liste des arrêts au clavier, vers la fin du panneau", () => {
    const html = withRouter(
      <LineView details={metro as unknown as LineDetails} linesById={linesById} />,
    );
    const panel = html.slice(html.indexOf('role="tabpanel"'));
    const skip = panel.match(/<a href="#([^"]+)"[^>]*>Passer la liste des arrêts<\/a>/);
    expect(skip).not.toBeNull();
    expect(panel.indexOf(skip?.[0] ?? "")).toBeLessThan(panel.indexOf("/arret/"));
    const target = panel.match(new RegExp(`<[^>]*id="${skip?.[1]}"[^>]*>`))?.[0];
    expect(target).toContain('tabindex="-1"');
    expect(panel.indexOf(target ?? "")).toBeGreaterThan(panel.lastIndexOf("/arret/"));
  });

  it("propose les onglets Arrêts, Horaires et Carte, Arrêts d'abord", () => {
    const html = withRouter(
      <LineView details={metro as unknown as LineDetails} linesById={linesById} />,
    );
    const tabs = [...html.matchAll(/role="tab"[^>]*aria-selected="(\w+)"[^>]*>([^<]+)</g)];
    expect(tabs.map(([, selected, label]) => [label, selected])).toEqual([
      ["Arrêts", "true"],
      ["Horaires", "false"],
      ["Carte", "false"],
    ]);
  });
});

describe("onglet Carte", () => {
  it("montre une carte libellée par la ligne et le sens, en chargement à l'ouverture", () => {
    const html = withRouter(
      <LineView details={metro as unknown as LineDetails} linesById={linesById} initialTab="map" />,
    );
    const panel = html.slice(html.indexOf('role="tabpanel"'));
    expect(panel).toMatch(
      /<section aria-label="Carte de la ligne Métro, vers Technopôle ou Georges Braque"/,
    );
    expect(panel).toMatch(/role="status"[^>]*><span class="visually-hidden">Chargement…/);
  });
});

describe("onglet Horaires", () => {
  /** Samedi 12 décembre 2026, 09:30 à Paris. */
  const render = (now = "2026-12-12T09:30:00+01:00") =>
    withRouter(
      <LineView
        details={metro as unknown as LineDetails}
        linesById={linesById}
        initialTab="timetable"
        serviceDates={serviceDates}
        clock={() => new Date(now)}
      />,
    );
  const rowOf = (html: string, stop: string) =>
    html.match(new RegExp(`<th scope="row"[^>]*><a[^>]*>${stop}</a></th>(.*?)</tr>`))?.[1] ?? "";

  it("affiche la grille du jour, une ligne par arrêt et une colonne par trajet", () => {
    const html = render();
    expect(html).toContain('value="2026-12-12"');
    expect(html).toContain('min="2026-12-08"');
    expect(html).toContain('max="2027-06-20"');
    expect(html).toMatch(
      /<caption[^>]*>Horaires vers Technopôle ou Georges Braque, samedi 12 décembre 2026\. Pour les prochains passages d&#x27;un arrêt, ouvrez sa page\.</,
    );
    expect(html.match(/<th scope="row"/g)).toHaveLength(31);
    expect(html.match(/<th scope="col"/g)).toHaveLength(1 + 29);
  });

  it("fait de chaque arrêt un lien vers sa page", () => {
    const html = render();
    const rowLinks = [...html.matchAll(/<th scope="row"[^>]*><a[^>]*href="([^"]+)"/g)];
    expect(rowLinks).toHaveLength(31);
    expect(rowLinks[0]?.[1]).toBe("/arret/tcar-st-bouli");
  });

  it("met en évidence le prochain passage de chaque arrêt", () => {
    const boulingrin = rowOf(render(), "Boulingrin");
    expect(boulingrin).toMatch(
      /data-next="true"[^>]*>10:05<span class="visually-hidden"> prochain passage/,
    );
    expect(boulingrin.match(/data-next/g)).toHaveLength(1);
  });

  it("annonce les arrêts non desservis par un trajet", () => {
    expect(rowOf(render(), "Technopôle")).toContain("non desservi");
  });

  it("légende les terminus quand le sens en a plusieurs", () => {
    expect(render()).toMatch(
      /aria-label="Terminus".*A<\/span> Technopôle.*B<\/span> Georges Braque/,
    );
  });

  it("dit qu'aucun trajet ne circule un jour sans service", () => {
    expect(render("2027-08-20T12:00:00+02:00")).toContain(
      "Aucun trajet dans ce sens le vendredi 20 août 2027.",
    );
  });
});

describe("coquille de la page arrêt", () => {
  it("s'affiche en chargement avant ses données", () => {
    expect(renderToString(<StopPage stopAreaId="tcar-st-tarts" />)).toContain("Chargement");
  });
});
