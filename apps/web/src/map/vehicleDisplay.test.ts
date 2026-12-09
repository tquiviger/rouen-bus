import type { LineVehicles } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import type { RealtimeSnapshot } from "../stop/realtimeDisplay.ts";
import metroVehicles from "./metroVehicles.fixture.json" with { type: "json" };
import { vehicleDisplay } from "./vehicleDisplay.ts";

// Réponse de la fonction pour le métro, sur le flux TCAR enregistré : 13 rames dans le sens 0,
// 7 dans le sens 1.
const metro = metroVehicles as LineVehicles;
const RECEIVED_AT = 1_000_000;

const snapshot = (
  response: LineVehicles | null,
  settled = true,
): RealtimeSnapshot<LineVehicles> => ({
  response,
  receivedAtMs: response ? RECEIVED_AT : null,
  settled,
});

const display = (response: LineVehicles | null, direction: 0 | 1 | null = 0, elapsedMs = 0) =>
  vehicleDisplay(snapshot(response), RECEIVED_AT + elapsedMs, direction);

describe("vehicleDisplay", () => {
  it("affiche les véhicules du sens choisi, orientés selon leur cap", () => {
    const shown = display(metro, 0);
    expect(shown.state).toBe("shown");
    expect(shown.vehicles.features).toHaveLength(13);
    expect(shown.vehicles.features[0]).toEqual({
      type: "Feature",
      properties: {
        id: "TCAR:Vehicle::834:LOC",
        heading: true,
        bearing: 90,
        dimmed: false,
      },
      geometry: { type: "Point", coordinates: [1.05824, 49.41616] },
    });
    expect(display(metro, 1).vehicles.features).toHaveLength(7);
  });

  it("garde tous les véhicules d'une ligne dont le sens n'est pas connu", () => {
    expect(display(metro, null).vehicles.features).toHaveLength(20);
  });

  it("compte les véhicules du sens dans le résumé", () => {
    expect(display(metro, 0).summary).toBe("13 véhicules en circulation dans ce sens.");
    const one = { ...metro, vehicles: metro.vehicles.slice(0, 1) };
    expect(display(one, 0).summary).toBe("1 véhicule en circulation dans ce sens.");
    expect(display({ ...metro, vehicles: [] }, 0).summary).toBe(
      "Aucun véhicule signalé dans ce sens pour le moment.",
    );
  });

  it("dessine sans flèche un véhicule sans cap", () => {
    const vehicles = [{ ...metro.vehicles[0], bearing: null }] as LineVehicles["vehicles"];
    expect(display({ ...metro, vehicles }).vehicles.features[0]?.properties).toMatchObject({
      heading: false,
      bearing: 0,
    });
  });

  it("estompe les véhicules d'un flux ancien", () => {
    const stale = display({ ...metro, status: "stale" }, 0);
    expect(stale.state).toBe("dimmed");
    expect(stale.vehicles.features.every((feature) => feature.properties.dimmed)).toBe(true);
  });

  it("vieillit la dernière réponse avec le temps écoulé côté client", () => {
    // Le flux a 0 s à la réponse : il dépasse 2 min après 121 s sans nouvelle réponse.
    const aged = display(metro, 0, 121_000);
    expect(aged.state).toBe("dimmed");
  });

  it("retire une position de plus de 2 minutes, comptée depuis son relevé", () => {
    // La première rame est relevée 4 s avant la réponse : retirée après 117 s de plus.
    const first = (elapsedMs: number) =>
      display(metro, 0, elapsedMs).vehicles.features.some(
        (feature) => feature.properties.id === "TCAR:Vehicle::834:LOC",
      );
    expect(first(116_000)).toBe(true);
    expect(first(117_000)).toBe(false);
  });

  it("retire les véhicules quand le flux est indisponible", () => {
    const down = display({ ...metro, status: "unavailable", feed: null, vehicles: [] });
    expect(down.state).toBe("removed");
    expect(down.vehicles.features).toEqual([]);
    expect(down.summary).toBe("");
  });

  it("n'affiche rien pour une ligne sans flux", () => {
    const uncovered = display({
      generated_at: metro.generated_at,
      covered: false,
      status: "unavailable",
      feed: null,
      vehicles: [],
    });
    expect(uncovered.state).toBe("uncovered");
    expect(uncovered.summary).toBe("");
  });

  it("attend la première réponse, puis retire les véhicules si elle échoue", () => {
    expect(vehicleDisplay(snapshot(null, false), RECEIVED_AT, 0).state).toBe("pending");
    expect(vehicleDisplay(snapshot(null, true), RECEIVED_AT, 0).state).toBe("removed");
  });
});
