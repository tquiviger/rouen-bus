import type { SearchIndex } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import searchIndex from "../search/searchIndex.fixture.json" with { type: "json" };
import type { SearchIndexState } from "../search/searchIndexLoader.ts";
import type { StopAreaState } from "../stop/stopAreaFeeds.ts";
import type { LocatorState, UserPosition } from "./locator.ts";
import { nearbyCards } from "./nearbyCards.ts";
import { nearbyStatus, nearbyView } from "./nearbyView.ts";

const index = searchIndex as unknown as SearchIndex;
const ready: SearchIndexState = { status: "ready", index, search: () => [] };
// Devant le Théâtre des Arts, au centre de Rouen.
const rouen: UserPosition = { lat: 49.43902, lon: 1.08881, accuracy: 15 };
const paris: UserPosition = { lat: 48.8566, lon: 2.3522, accuracy: 15 };
const located = (position: UserPosition, refreshed = false): LocatorState => ({
  status: "located",
  position,
  refreshed,
});

describe("nearbyView", () => {
  it("n'affiche rien pendant la lecture de l'autorisation", () => {
    expect(nearbyView({ status: "unchecked" }, ready)).toEqual({ kind: "waiting" });
    expect(nearbyView({ status: "checking" }, ready)).toEqual({ kind: "waiting" });
  });

  it("propose le bouton tant que l'usager n'a rien demandé", () => {
    expect(nearbyView({ status: "idle" }, { status: "loading" })).toEqual({ kind: "prompt" });
  });

  it("attend l'index une fois la position connue", () => {
    expect(nearbyView(located(rouen), { status: "loading" })).toEqual({ kind: "indexLoading" });
    expect(nearbyView(located(rouen), { status: "error", failure: "network" })).toEqual({
      kind: "indexError",
      failure: "network",
    });
  });

  it("calcule les arrêts à proximité sur l'index chargé", () => {
    const view = nearbyView(located(rouen), ready);
    expect(view.kind).toBe("results");
    if (view.kind !== "results") return;
    expect(view.position).toBe(rouen);
    expect(view.refresh).toBeNull();
    expect(view.nearby.kind).toBe("nearby");
    if (view.nearby.kind === "outside") return;
    expect(view.nearby.stopAreas[0]?.stopArea.id).toBe("tcar-st-tarts");
    expect(view.nearby.stopAreas.length).toBeLessThanOrEqual(5);
  });

  it("garde les échecs de la première localisation", () => {
    expect(nearbyView({ status: "locating", position: null }, ready)).toEqual({ kind: "locating" });
    expect(nearbyView({ status: "denied", position: null }, ready)).toEqual({ kind: "denied" });
    expect(nearbyView({ status: "timeout", position: null }, ready)).toEqual({ kind: "failed" });
    expect(nearbyView({ status: "unavailable", position: null }, ready)).toEqual({
      kind: "failed",
    });
  });

  it("garde la dernière liste pendant une actualisation, et après son échec", () => {
    const refresh = (state: LocatorState) => {
      const view = nearbyView(state, ready);
      return view.kind === "results" && view.position === rouen ? view.refresh : view.kind;
    };
    expect(refresh({ status: "locating", position: rouen })).toBe("locating");
    expect(refresh({ status: "denied", position: rouen })).toBe("denied");
    expect(refresh({ status: "timeout", position: rouen })).toBe("failed");
    expect(refresh(located(rouen, true))).toBe("done");
  });
});

describe("nearbyStatus", () => {
  it("annonce la recherche, puis le nombre d'arrêts trouvés", () => {
    expect(nearbyStatus({ kind: "locating" })).toBe("Recherche de votre position…");
    expect(nearbyStatus(nearbyView(located(rouen), ready))).toMatch(
      /^[2-5] arrêts à moins de 1 km\.$/,
    );
  });

  it("annonce une position actualisée, même quand la liste ne change pas", () => {
    expect(nearbyStatus(nearbyView(located(rouen, true), ready))).toMatch(
      /^Position actualisée\. [2-5] arrêts à moins de 1 km\.$/,
    );
  });

  it("annonce une actualisation en cours ou ratée", () => {
    expect(nearbyStatus(nearbyView({ status: "locating", position: rouen }, ready))).toBe(
      "Recherche de votre position…",
    );
    expect(nearbyStatus(nearbyView({ status: "unavailable", position: rouen }, ready))).toBe(
      "Position introuvable.",
    );
  });

  it("annonce l'usager hors du réseau", () => {
    expect(nearbyStatus(nearbyView(located(paris), ready))).toBe(
      "Vous semblez hors du réseau Astuce.",
    );
  });

  it("ne change pas au rafraîchissement des passages, sauf quand tous les arrêts échouent", () => {
    const view = nearbyView(located(rouen), ready);
    if (view.kind !== "results" || view.nearby.kind === "outside") throw new Error();
    const found = nearbyStatus(view);
    const { stopAreas } = view.nearby;
    const cards = (first: StopAreaState, others: StopAreaState = first) =>
      nearbyCards(
        stopAreas,
        new Map(stopAreas.map(({ stopArea }, i) => [stopArea.id, i === 0 ? first : others])),
      );
    expect(stopAreas.length).toBeGreaterThan(1);
    expect(nearbyStatus(view, cards({ status: "loading" }))).toBe(found);
    expect(
      nearbyStatus(view, cards({ status: "error", failure: "server" }, { status: "loading" })),
    ).toBe(found);
    expect(nearbyStatus(view, cards({ status: "error", failure: "network" }))).toBe(
      `${found} Les prochains passages n'ont pas pu être chargés. Connexion indisponible. Vérifiez votre accès à internet.`,
    );
  });

  it("se tait avant toute demande", () => {
    expect(nearbyStatus({ kind: "prompt" })).toBe("");
  });
});
