import type { LineDetails } from "@rouen-bus/core";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import metro from "../line/metro.fixture.json" with { type: "json" };
import { MapPanelView, type MapPanelViewProps, mapLabel } from "./LineMapPanel.tsx";

const details = metro as unknown as LineDetails;
const noop = () => {};
const view = (state: MapPanelViewProps["state"], vehicleSummary = "") =>
  renderToString(
    <MapPanelView
      state={state}
      label="Carte"
      vehicleSummary={vehicleSummary}
      onRetry={noop}
      onShowStops={noop}
    >
      <canvas />
    </MapPanelView>,
  );

describe("mapLabel", () => {
  it("nomme la ligne et le sens affiché", () => {
    expect(mapLabel(details, 1)).toBe("Carte de la ligne Métro, vers Boulingrin");
  });
});

describe("MapPanelView", () => {
  it("garde la place de la carte sous une silhouette pendant le chargement", () => {
    const html = view({ status: "loading" });
    expect(html).toMatch(/^<section aria-label="Carte"/);
    expect(html).toContain("<canvas>");
    expect(html).toContain("Chargement…");
  });

  it("retire la silhouette une fois la carte prête", () => {
    const html = view({ status: "ready" });
    expect(html).toContain("<canvas>");
    expect(html).not.toContain("Chargement");
  });

  it("propose de réessayer quand le module ou le fond de carte ne répond pas", () => {
    const html = view({ status: "error", failure: "network" });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Connexion indisponible.");
    expect(html).toContain("Réessayer");
    expect(html).not.toContain("<canvas>");
  });

  it("renvoie vers la liste des arrêts sans WebGL", () => {
    const html = view({ status: "noWebgl" });
    expect(html).toContain("La carte ne peut pas s&#x27;afficher sur cet appareil.");
    expect(html).toMatch(/<button[^>]*>Voir la liste des arrêts<\/button>/);
    expect(html).not.toContain("<canvas>");
  });

  it("résume les véhicules sous la carte, dans une zone live présente dès le chargement", () => {
    expect(view({ status: "loading" })).toMatch(/<canvas><\/canvas>.*<p role="status"[^>]*><\/p>/);
    expect(view({ status: "ready" }, "13 véhicules en circulation dans ce sens.")).toMatch(
      /<p role="status"[^>]*>13 véhicules en circulation dans ce sens.<\/p><\/section>$/,
    );
  });
});
