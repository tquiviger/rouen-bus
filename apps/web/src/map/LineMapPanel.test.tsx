import type { LineDetails } from "@rouen-bus/core";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import metro from "../line/metro.fixture.json" with { type: "json" };
import { MapPanelView, type MapPanelViewProps, mapLabel } from "./LineMapPanel.tsx";
import type { VehicleSummary } from "./vehicleDisplay.ts";

const details = metro as unknown as LineDetails;
const noop = () => {};
const view = (
  state: MapPanelViewProps["state"],
  vehicleSummary: VehicleSummary = { status: "", age: "" },
) =>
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

  it("dit seulement que la carte ne s'affiche pas sans WebGL, faute de liste où renvoyer", () => {
    const html = renderToString(
      <MapPanelView
        state={{ status: "noWebgl" }}
        label="Carte"
        vehicleSummary={{ status: "", age: "" }}
        onRetry={noop}
      />,
    );
    expect(html).toContain("La carte ne peut pas s&#x27;afficher sur cet appareil.");
    expect(html).not.toContain("<button");
  });

  it("annonce la carte indisponible, sans réessai voué à l'échec, quand la ligne n'a pas de fichier", () => {
    const html = view({ status: "unavailable" });
    expect(html).toMatch(
      /<div role="status"[^>]*><p[^>]*>La carte de cette ligne est indisponible.<\/p><\/div>/,
    );
    expect(html).not.toContain("Réessayer");
    expect(html).not.toContain("<canvas>");
  });

  it("résume les véhicules sous la carte, dans une zone live présente dès le chargement", () => {
    expect(view({ status: "loading" })).toMatch(
      /<canvas><\/canvas>.*<p[^>]*><span role="status"><\/span><\/p>/,
    );
    const summary = {
      status: "13 véhicules en circulation dans ce sens.",
      age: "Dernier relevé il y a 40 s.",
    };
    expect(view({ status: "ready" }, summary)).toMatch(
      /<p[^>]*><span role="status">13 véhicules en circulation dans ce sens.<\/span> Dernier relevé il y a 40 s.<\/p><\/section>$/,
    );
  });

  it("annonce l'état sans l'âge du relevé, qui change à chaque battement", () => {
    const html = view(
      { status: "ready" },
      { status: "Positions anciennes.", age: "Dernier relevé il y a 3 min." },
    );
    expect(html).toContain('<span role="status">Positions anciennes.</span> Dernier relevé');
    expect(html).not.toMatch(/<p[^>]*role="status"/);
  });

  it("décrit chaque passage sous la carte, hors de la zone live : il change à chaque battement", () => {
    const html = view(
      { status: "ready" },
      {
        status: "Positions anciennes.",
        age: "Dernier relevé il y a 3 min.",
        followed: ["3 min, à Boulingrin", "14:32, supprimé"],
      },
    );
    expect(html).toMatch(
      /<span role="status">Positions anciennes.<\/span> Dernier relevé il y a 3 min.<\/p><ul[^>]*><li>3 min, à Boulingrin<\/li><li>14:32, supprimé<\/li><\/ul><\/section>$/,
    );
    expect(html).not.toMatch(/aria-live|role="(alert|log)"/);
  });

  it("n'ajoute pas de liste vide sans phrase à dire", () => {
    expect(view({ status: "ready" }, { status: "", age: "", followed: [] })).not.toContain("<ul");
  });

  it.each([
    "Aucun véhicule signalé dans ce sens pour le moment.",
    "Positions des véhicules indisponibles.",
    "La position des véhicules n'est pas publiée pour cette ligne.",
  ])("affiche « %s » sous la carte", (status) => {
    const html = view({ status: "ready" }, { status, age: "" });
    expect(html).toContain(`<span role="status">${status.replace("'", "&#x27;")}</span></p>`);
  });
});
