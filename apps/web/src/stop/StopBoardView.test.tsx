import type { Line, ServiceDates, StopDepartures } from "@rouen-bus/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StopBoardView } from "./StopBoardView.tsx";
import fixture from "./stopBoard.fixture.json" with { type: "json" };
import { createStopBoard } from "./stopBoard.ts";

const input = (departures: StopDepartures) => ({
  departures,
  serviceDates: fixture.serviceDates as ServiceDates,
  lines: fixture.lines as Line[],
});
const theatre = fixture.stops.theatre as unknown as StopDepartures;

function render(departures: StopDepartures, iso: string, view: "line" | "hour") {
  const now = new Date(iso);
  const board = createStopBoard(input(departures))(now);
  const html = renderToStaticMarkup(
    <StopBoardView board={board} now={now} view={view} onViewChange={() => {}} />,
  );
  // Texte lu par l'usager, balises retirées.
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replaceAll("&lt;", "<")
    .replaceAll("&#x27;", "'");
}

describe("StopBoardView", () => {
  it("affiche par défaut un bloc par ligne et une ligne par sens", () => {
    const text = render(theatre, "2026-12-11T07:00:00Z", "line");
    expect(text).toContain("Ligne Métro");
    expect(text).toContain("Vers Georges Braque ou Technopôle");
    expect(text).toContain("1 min Technopôle 4 min Georges Braque 8 min Technopôle");
    expect(text).toContain("Vers Boulingrin < 1 min 3 min 7 min");
    expect(text.indexOf("Ligne Métro")).toBeLessThan(text.indexOf("Ligne T1"));
    expect(text).toContain("Départ de ligne : l'autre sens a son terminus ici.");
  });

  it("annonce la fin de service d'un sens avec l'heure de reprise", () => {
    const text = render(theatre, "2026-12-11T21:00:00Z", "line");
    expect(text).toContain("Vers Bel Air Fin de service, reprise demain 06:15");
  });

  it("annonce la fin de service de tout l'arrêt", () => {
    const only33 = { ...theatre, groups: theatre.groups.filter((g) => g.line === "tcar-33") };
    expect(render(only33, "2026-12-11T20:00:00Z", "line")).toContain("Fin de service à cet arrêt.");
  });

  it("liste les passages par heure avec leur ligne", () => {
    const text = render(theatre, "2026-12-11T07:00:00Z", "hour");
    expect(text).toContain(
      "Ligne Métro Boulingrin < 1 min Horaire théorique Ligne T1 Mont aux Malades < 1 min",
    );
  });

  it("dit qu'un arrêt n'a aucun passage prévu", () => {
    const empty = { stopAreaId: "tcar-vide", services: [], groups: [] };
    expect(render(empty, "2026-12-11T07:00:00Z", "line")).toContain(
      "Aucun passage prévu à cet arrêt dans les 7 prochains jours.",
    );
  });
});
