import type { SearchIndex } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import searchIndex from "../search/searchIndex.fixture.json" with { type: "json" };
import type { SearchIndexState } from "../search/searchIndexLoader.ts";
import type { StopAreaState } from "../stop/stopAreaFeeds.ts";
import type { LocatorState, UserPosition } from "./locator.ts";
import { nearbyCards } from "./nearbyCards.ts";
import { approximationNotice, nearbyAlert, nearbyStatus, nearbyView } from "./nearbyView.ts";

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

  it("garde les échecs de la première localisation, en distinguant leur cause", () => {
    expect(nearbyView({ status: "locating", position: null }, ready)).toEqual({ kind: "locating" });
    for (const error of ["denied", "unavailable", "timeout"] as const) {
      expect(nearbyView({ status: error, position: null, requested: true }, ready)).toEqual({
        kind: "failed",
        error,
        alert: true,
      });
    }
    expect(nearbyView({ status: "denied", position: null, requested: false }, ready)).toEqual({
      kind: "failed",
      error: "denied",
      alert: false,
    });
  });

  it("garde la dernière liste pendant une actualisation, et après son échec", () => {
    const refresh = (state: LocatorState) => {
      const view = nearbyView(state, ready);
      return view.kind === "results" && view.position === rouen ? view.refresh : view.kind;
    };
    expect(refresh({ status: "locating", position: rouen })).toBe("locating");
    expect(refresh({ status: "denied", position: rouen, requested: true })).toEqual({
      error: "denied",
      alert: true,
    });
    expect(refresh({ status: "timeout", position: rouen, requested: true })).toEqual({
      error: "timeout",
      alert: true,
    });
    expect(refresh(located(rouen, true))).toBe("done");
  });

  it("explique l'absence de géolocalisation avant tout état de la localisation", () => {
    expect(nearbyView({ status: "idle" }, ready, "insecure")).toEqual({
      kind: "unsupported",
      reason: "insecure",
    });
    expect(nearbyView({ status: "unchecked" }, ready, "missing")).toEqual({
      kind: "unsupported",
      reason: "missing",
    });
  });

  it("signale une précision au-delà de 200 m, arrondie à la centaine supérieure", () => {
    const approximateTo = (accuracy: number) => {
      const view = nearbyView(located({ ...rouen, accuracy }), ready);
      return view.kind === "results" ? view.approximateTo : view.kind;
    };
    expect(approximateTo(15)).toBeNull();
    expect(approximateTo(200)).toBeNull();
    expect(approximateTo(201)).toBe(300);
    expect(approximateTo(1_240)).toBe(1_300);
  });
});

describe("approximationNotice", () => {
  it("donne la marge, et met en doute la liste au-delà du rayon de 1 km", () => {
    expect(approximationNotice(300)).toBe("Position approximative, à 300 m près.");
    expect(approximationNotice(1_000)).toBe("Position approximative, à 1 km près.");
    expect(approximationNotice(1_300)).toBe(
      "Position très approximative, à 1,3 km près. Les arrêts listés peuvent être loin de vous.",
    );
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
    expect(
      nearbyStatus(nearbyView({ status: "unavailable", position: rouen, requested: false }, ready)),
    ).toMatch(/^Position introuvable\. [2-5] arrêts à moins de 1 km\.$/);
  });

  it("dit chaque échec poliment quand il ne suit pas un geste de l'usager", () => {
    const status = (error: "denied" | "unavailable" | "timeout") =>
      nearbyStatus(nearbyView({ status: error, position: null, requested: false }, ready));
    expect(status("denied")).toBe("Géolocalisation refusée.");
    expect(status("unavailable")).toBe("Position introuvable.");
    expect(status("timeout")).toBe("Délai de localisation dépassé.");
    expect(
      nearbyAlert(nearbyView({ status: "denied", position: null, requested: false }, ready)),
    ).toBe("");
  });

  it("laisse à l'alerte l'échec qui suit un geste de l'usager, liste gardée ou non", () => {
    const first = nearbyView({ status: "timeout", position: null, requested: true }, ready);
    expect(nearbyAlert(first)).toBe("Délai de localisation dépassé.");
    expect(nearbyStatus(first)).toBe("");
    const kept = nearbyView({ status: "timeout", position: rouen, requested: true }, ready);
    expect(nearbyAlert(kept)).toBe("Délai de localisation dépassé.");
    expect(nearbyStatus(kept)).toMatch(/^[2-5] arrêts à moins de 1 km\.$/);
    expect(nearbyAlert(nearbyView(located(rouen), ready))).toBe("");
  });

  it("explique pourquoi la géolocalisation manque", () => {
    expect(nearbyStatus(nearbyView({ status: "idle" }, ready, "insecure"))).toBe(
      "Géolocalisation impossible sur une connexion non sécurisée.",
    );
    expect(nearbyStatus(nearbyView({ status: "idle" }, ready, "missing"))).toBe(
      "Géolocalisation indisponible dans ce navigateur.",
    );
  });

  it("ajoute la précision au nombre d'arrêts quand la position est approximative", () => {
    expect(nearbyStatus(nearbyView(located({ ...rouen, accuracy: 450 }), ready))).toMatch(
      /^[2-5] arrêts à moins de 1 km\. Position approximative, à 500 m près\.$/,
    );
  });

  it("laisse le titre ciblé par le focus dire que l'usager est hors du réseau", () => {
    expect(nearbyStatus(nearbyView(located(paris), ready))).toBe("");
    expect(nearbyStatus(nearbyView(located(paris, true), ready))).toBe("Position actualisée.");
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
