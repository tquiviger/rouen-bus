import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import LinePage from "./LinePage.tsx";
import StopPage from "./StopPage.tsx";

// Chargées à la demande, ces pages ne sont pas rendues par renderToString via <App>.
describe("coquilles des pages chargées à la demande", () => {
  it("la page ligne reçoit l'identifiant de la ligne", () => {
    expect(renderToString(<LinePage lineId="tcar-91" />)).toContain("tcar-91");
  });

  it("la page arrêt reçoit l'identifiant de la zone d'arrêt", () => {
    expect(renderToString(<StopPage stopAreaId="tcar-st-tarts" />)).toContain("tcar-st-tarts");
  });
});
