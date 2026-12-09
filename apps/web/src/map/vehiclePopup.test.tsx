import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Visibility } from "../stop/livePolling.ts";
import type { VehicleCollection, VehicleFeature } from "./vehicleDisplay.ts";
import { startPopupClock, vehiclePopup, vehiclePopupText } from "./vehiclePopup.tsx";

// Relevé à 1 000 s sur l'horloge du serveur, en avance de 5 s sur celle du client.
const MEASURED_AT = 995_000;
const LAYERS = ["vehicles-icon"];
const termini = { 0: "Technopôle ou Georges Braque", 1: "Boulingrin" };

const vehicle = (
  properties: Partial<VehicleFeature["properties"]> = {},
  coordinates: readonly [number, number] = [1.05824, 49.41616],
): VehicleFeature => ({
  type: "Feature",
  properties: {
    id: "V1",
    heading: true,
    bearing: 90,
    dimmed: false,
    direction: 0,
    timestamp: 1000,
    clockOffsetMs: -5000,
    ...properties,
  },
  geometry: { type: "Point", coordinates },
});

const collection = (...features: VehicleFeature[]): VehicleCollection => ({
  type: "FeatureCollection",
  features,
});

describe("vehiclePopupText", () => {
  it("donne le terminus du sens du véhicule et l'âge de sa position", () => {
    expect(vehiclePopupText(vehicle().properties, termini, MEASURED_AT + 35_000)).toEqual({
      title: "Vers Technopôle ou Georges Braque",
      age: "Position relevée il y a 30 s",
    });
    expect(
      vehiclePopupText(vehicle({ direction: 1 }).properties, termini, MEASURED_AT + 95_000),
    ).toEqual({ title: "Vers Boulingrin", age: "Position relevée il y a 1 min" });
  });

  it("vieillit avec l'heure du client, sans âge négatif", () => {
    const { properties } = vehicle();
    expect(vehiclePopupText(properties, termini, MEASURED_AT - 3000).age).toBe(
      "Position relevée il y a moins de 10 s",
    );
    expect(vehiclePopupText(properties, termini, MEASURED_AT + 12_000).age).toBe(
      "Position relevée il y a 10 s",
    );
  });

  it("n'invente pas de terminus pour un sens sans libellé", () => {
    expect(vehiclePopupText(vehicle().properties, {}, MEASURED_AT).title).toBe("Véhicule");
  });
});

describe("startPopupClock", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function fakeVisibility() {
    let hidden = false;
    const listeners = new Set<() => void>();
    const visibility: Visibility = {
      isHidden: () => hidden,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    const set = (next: boolean) => {
      hidden = next;
      for (const listener of listeners) listener();
    };
    return { visibility, set, listeners };
  }

  it("bat chaque seconde, onglet visible seulement, et repart au retour", () => {
    const { visibility, set } = fakeVisibility();
    const onTick = vi.fn();
    startPopupClock(visibility, onTick);
    onTick.mockClear();
    vi.advanceTimersByTime(3000);
    expect(onTick).toHaveBeenCalledTimes(3);
    set(true);
    vi.advanceTimersByTime(10_000);
    expect(onTick).toHaveBeenCalledTimes(3);
    set(false);
    expect(onTick).toHaveBeenCalledTimes(4);
  });

  it("s'arrête et se désabonne à la fermeture de la bulle", () => {
    const { visibility, set, listeners } = fakeVisibility();
    const onTick = vi.fn();
    const stop = startPopupClock(visibility, onTick);
    stop();
    onTick.mockClear();
    vi.advanceTimersByTime(5000);
    set(false);
    expect(onTick).not.toHaveBeenCalled();
    expect(listeners.size).toBe(0);
  });
});

describe("vehiclePopup", () => {
  it("passe avant les zones d'arrêt dans la zone de toucher", () => {
    expect(vehiclePopup(collection(), termini, LAYERS).priority).toBeGreaterThan(0);
  });

  it("affiche le sens et l'âge d'un véhicule présent", () => {
    const popup = vehiclePopup(collection(vehicle()), termini, LAYERS);
    const html = renderToStaticMarkup(popup.content("V1"));
    expect(html).toContain("Vers Technopôle ou Georges Braque");
    expect(html).toContain("Position relevée il y a");
    // L'âge change toutes les 10 s : il ne doit jamais être annoncé.
    expect(html).not.toMatch(/role="(status|alert)"|aria-live/);
  });

  it("n'ouvre rien pour un véhicule disparu, ce qui ferme sa bulle", () => {
    const popup = vehiclePopup(collection(vehicle()), termini, LAYERS);
    expect(popup.content("V2")).toBeNull();
    expect(popup.locate?.("V2")).toBeNull();
  });

  it("garde le premier véhicule d'un identifiant publié deux fois", () => {
    const popup = vehiclePopup(
      collection(vehicle({}, [1.06, 49.42]), vehicle({ direction: 1 }, [1.1, 49.5])),
      termini,
      LAYERS,
    );
    expect(popup.locate?.("V1")).toEqual([1.06, 49.42]);
    expect(renderToStaticMarkup(popup.content("V1"))).toContain("Vers Technopôle");
  });

  it("titre « Véhicule » la bulle d'un véhicule sans terminus connu", () => {
    const popup = vehiclePopup(collection(vehicle()), {}, LAYERS);
    expect(renderToStaticMarkup(popup.content("V1"))).toContain("Véhicule");
  });

  it("place la bulle à la dernière position du véhicule", () => {
    const moved = vehiclePopup(collection(vehicle({}, [1.06, 49.42])), termini, LAYERS);
    expect(moved.locate?.("V1")).toEqual([1.06, 49.42]);
  });
});
