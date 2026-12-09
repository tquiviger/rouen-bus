import type { LineDetails } from "@rouen-bus/core";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LineData } from "../line/lineData.ts";
import metro from "../line/metro.fixture.json" with { type: "json" };
import { MapPanelView } from "./LineMapPanel.tsx";
import { loadLineState } from "./StopMapPanel.tsx";

const details = metro as unknown as LineDetails;

/** Panneau rendu pour l'état tiré du chargement du fichier de la ligne. */
async function panelFor(load: (lineId: string) => Promise<LineData>) {
  const state = await loadLineState("tcar-90", load);
  if (state.status === "ready") return state;
  return renderToString(
    <MapPanelView
      state={state}
      label="Carte"
      vehicleSummary={{ status: "", age: "" }}
      onRetry={() => {}}
    />,
  );
}

describe("loadLineState", () => {
  it("passe le fichier de la ligne à la carte", async () => {
    expect(
      await panelFor(async () => ({ status: "ready", details, linesById: new Map() })),
    ).toEqual({
      status: "ready",
      details,
    });
  });

  it("dit la carte indisponible, sans « Réessayer », pour une ligne sans fichier", async () => {
    const html = await panelFor(async () => ({ status: "notFound" }));
    expect(html).toContain("La carte de cette ligne est indisponible.");
    expect(html).not.toContain("Réessayer");
  });

  it("propose de réessayer quand le chargement échoue", async () => {
    const html = await panelFor(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(html).toContain("Réessayer");
  });
});
