import type { LineVehicles } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import type { RealtimeSnapshot } from "../stop/realtimeDisplay.ts";
import type { MapFocus } from "./mapFocus.ts";
import metroVehicles from "./metroVehicles.fixture.json" with { type: "json" };
import { readingAge, vehicleDisplay } from "./vehicleDisplay.ts";

// Réponse de la fonction pour le métro, sur le flux TCAR enregistré : 13 rames dans le sens 0,
// 7 dans le sens 1.
const metro = metroVehicles as LineVehicles;
const feed = metro.feed as NonNullable<LineVehicles["feed"]>;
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
        direction: 0,
        timestamp: metro.generated_at - 4,
        // Génération de la réponse sur l'horloge du client, moins celle du serveur.
        clockOffsetMs: RECEIVED_AT - metro.generated_at * 1000,
      },
      geometry: { type: "Point", coordinates: [1.05824, 49.41616] },
    });
    expect(display(metro, 1).vehicles.features).toHaveLength(7);
  });

  it("garde tous les véhicules d'une ligne dont le sens n'est pas connu", () => {
    expect(display(metro, null).vehicles.features).toHaveLength(20);
  });

  it("compte les véhicules du sens et donne l'âge du relevé", () => {
    expect(display(metro, 0, 40_000).summary).toEqual({
      status: "13 véhicules en circulation dans ce sens.",
      age: "Dernier relevé il y a 40 s.",
    });
    const one = { ...metro, vehicles: metro.vehicles.slice(0, 1) };
    expect(display(one, 0).summary.status).toBe("1 véhicule en circulation dans ce sens.");
    expect(display(metro, null).summary.status).toBe(
      "20 véhicules en circulation sur cette ligne.",
    );
  });

  it("n'annonce pas le vieillissement du relevé, seulement le changement d'état", () => {
    const fresh = display(metro, 0, 0).summary;
    const later = display(metro, 0, 30_000).summary;
    expect(later.status).toBe(fresh.status);
    expect(later.age).not.toBe(fresh.age);
  });

  it("signale qu'aucun véhicule n'est en circulation", () => {
    expect(display({ ...metro, vehicles: [] }, 0, 20_000).summary).toEqual({
      status: "Aucun véhicule signalé dans ce sens pour le moment.",
      age: "Dernier relevé il y a 20 s.",
    });
    expect(display({ ...metro, vehicles: [] }, null).summary.status).toBe(
      "Aucun véhicule signalé sur cette ligne pour le moment.",
    );
  });

  it("dessine sans flèche un véhicule sans cap", () => {
    const vehicles = [{ ...metro.vehicles[0], bearing: null }] as LineVehicles["vehicles"];
    expect(display({ ...metro, vehicles }).vehicles.features[0]?.properties).toMatchObject({
      heading: false,
      bearing: 0,
    });
  });

  it("signale des positions anciennes avec leur âge", () => {
    const old = { ...metro, status: "stale" as const, feed: { ...feed, age: 200 } };
    const stale = display({ ...old, vehicles: [] }, 0);
    expect(stale.state).toBe("dimmed");
    expect(stale.summary).toEqual({
      status: "Positions anciennes.",
      age: "Dernier relevé il y a 3 min.",
    });
  });

  it("vieillit la dernière réponse avec le temps écoulé côté client", () => {
    // Le flux a 0 s à la réponse : il dépasse 2 min après 121 s sans nouvelle réponse.
    const aged = display(metro, 0, 121_000);
    expect(aged.state).toBe("dimmed");
    expect(aged.summary).toEqual({
      status: "Positions anciennes.",
      age: "Dernier relevé il y a 2 min.",
    });
  });

  it("estompe les véhicules d'un flux incomplet et le signale", () => {
    const incomplete = display({ ...metro, status: "stale" }, 0, 30_000);
    expect(incomplete.state).toBe("dimmed");
    expect(incomplete.vehicles.features).toHaveLength(13);
    expect(incomplete.vehicles.features.every((feature) => feature.properties.dimmed)).toBe(true);
    expect(incomplete.summary).toEqual({
      status:
        "13 véhicules en circulation dans ce sens. Positions incomplètes, des véhicules peuvent manquer.",
      age: "Dernier relevé il y a 30 s.",
    });
    // Sans horodatage d'en-tête, l'âge du relevé n'est pas connu.
    const undated = { ...metro, status: "stale" as const, feed: { ...feed, age: null } };
    expect(display({ ...undated, vehicles: [] }).summary).toEqual({
      status: "Positions incomplètes, des véhicules peuvent manquer.",
      age: "",
    });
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
    expect(down.summary).toEqual({ status: "Positions des véhicules indisponibles.", age: "" });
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
    expect(uncovered.summary).toEqual({
      status: "La position des véhicules n'est pas publiée pour cette ligne.",
      age: "",
    });
  });

  it("attend la première réponse, puis retire les véhicules si elle échoue", () => {
    const pending = vehicleDisplay(snapshot(null, false), RECEIVED_AT, 0);
    expect(pending.state).toBe("pending");
    expect(pending.summary).toEqual({ status: "", age: "" });
    const failed = vehicleDisplay(snapshot(null, true), RECEIVED_AT, 0);
    expect(failed.state).toBe("removed");
    expect(failed.summary.status).toBe("Positions des véhicules indisponibles.");
  });
});

describe("vehicleDisplay avec une mise au point", () => {
  const stopArea = { id: "tcar-st-tarts", name: "Théâtre des Arts", lon: 1.09333, lat: 49.4431 };
  // Rames du sens 0 dans la fixture : TCAR:2759 (832), TCAR:2745 (846), TCAR:2803 (834).
  const departures: MapFocus["departures"] = [
    { tripId: "TCAR:2759", wait: "3 min", kind: "realtime" },
    { tripId: "TCAR:9999", wait: "8 min", kind: "realtime" },
    { tripId: "TCAR:2745", wait: "14 min", kind: "theoretical" },
  ];
  const focusOn = (listed: MapFocus["departures"]): MapFocus => ({ stopArea, departures: listed });
  const focused = (
    response: LineVehicles | null,
    listed: MapFocus["departures"] = departures,
    elapsedMs = 0,
  ) => vehicleDisplay(snapshot(response), RECEIVED_AT + elapsedMs, 0, focusOn(listed));
  const drawn = (shown: ReturnType<typeof focused>) =>
    shown.vehicles.features.map(({ properties }) => [properties.id, properties.wait]);

  it("ne dessine que les véhicules des passages listés, chacun avec l'attente de la liste", () => {
    const shown = focused(metro);
    expect(shown.state).toBe("shown");
    // Les 11 autres rames du sens sont masquées ; le passage théorique a aussi son véhicule.
    expect(drawn(shown)).toEqual([
      ["TCAR:Vehicle::832:LOC", "3 min"],
      ["TCAR:Vehicle::846:LOC", "14 min"],
    ]);
  });

  it("joint chaque passage à son véhicule, dans l'ordre de la liste", () => {
    const followed = focused(metro).followed;
    expect(followed.map(({ departure }) => departure)).toEqual(departures);
    expect(followed.map(({ vehicle }) => vehicle?.vehicle_id ?? null)).toEqual([
      "TCAR:Vehicle::832:LOC",
      null,
      "TCAR:Vehicle::846:LOC",
    ]);
    // Réponse antérieure à #128, restée en cache : le véhicule n'a pas de zone d'arrêt courante.
    expect(followed[0]?.vehicle?.current_stop).toBeUndefined();
  });

  it("ne suit pas le véhicule d'un passage supprimé", () => {
    const shown = focused(metro, [{ tripId: "TCAR:2759", wait: "14:32", kind: "cancelled" }]);
    expect(drawn(shown)).toEqual([]);
    expect(shown.followed[0]?.vehicle).toBeNull();
  });

  it("dessine une fois, avec la première attente, un trajet listé deux fois", () => {
    const loop = focused(metro, [
      { tripId: "TCAR:2759", wait: "3 min", kind: "realtime" },
      { tripId: "TCAR:2759", wait: "25 min", kind: "theoretical" },
    ]);
    expect(drawn(loop)).toEqual([["TCAR:Vehicle::832:LOC", "3 min"]]);
    expect(loop.followed.map(({ vehicle }) => vehicle?.vehicle_id)).toEqual([
      "TCAR:Vehicle::832:LOC",
      "TCAR:Vehicle::832:LOC",
    ]);
  });

  it("ne dessine ni ne suit un véhicule dont la position a plus de 2 minutes", () => {
    const aged = focused(metro, departures, 117_000);
    expect(drawn(aged)).toEqual([]);
    expect(aged.followed.every(({ vehicle }) => vehicle === null)).toBe(true);
  });

  it("n'annonce rien quand les positions sont à jour, mais donne l'âge du relevé", () => {
    expect(focused(metro, departures, 40_000).summary).toEqual({
      status: "",
      age: "Dernier relevé il y a 40 s.",
    });
  });

  it("estompe les véhicules suivis et signale des positions anciennes", () => {
    const old = { ...metro, status: "stale" as const, feed: { ...feed, age: 200 } };
    const stale = focused(old);
    expect(stale.state).toBe("dimmed");
    expect(stale.vehicles.features.map(({ properties }) => properties.dimmed)).toEqual([
      true,
      true,
    ]);
    expect(stale.summary).toEqual({
      status: "Positions anciennes.",
      age: "Dernier relevé il y a 3 min.",
    });
  });

  it("signale des positions incomplètes, comme la carte de la page ligne", () => {
    expect(focused({ ...metro, status: "stale" }, departures, 30_000).summary).toEqual({
      status: "Positions incomplètes, des véhicules peuvent manquer.",
      age: "Dernier relevé il y a 30 s.",
    });
  });

  it("dit que l'exploitant ne publie pas la position de ses véhicules", () => {
    const uncovered = focused({
      generated_at: metro.generated_at,
      covered: false,
      status: "unavailable",
      feed: null,
      vehicles: [],
    });
    expect(uncovered.state).toBe("uncovered");
    expect(uncovered.summary).toEqual({
      status: "Cet exploitant ne publie pas la position de ses véhicules.",
      age: "",
    });
    expect(uncovered.followed.map(({ vehicle }) => vehicle)).toEqual([null, null, null]);
  });

  it("dit que les positions sont indisponibles et ne suit aucun véhicule", () => {
    const down = focused({ ...metro, status: "unavailable", feed: null, vehicles: [] });
    expect(down.summary).toEqual({ status: "Positions des véhicules indisponibles.", age: "" });
    expect(down.followed.map(({ vehicle }) => vehicle)).toEqual([null, null, null]);
    const pending = vehicleDisplay(snapshot(null, false), RECEIVED_AT, 0, focusOn(departures));
    expect(pending.summary.status).toBe("");
    expect(pending.followed.map(({ vehicle }) => vehicle)).toEqual([null, null, null]);
  });
});

describe("readingAge", () => {
  it("arrondit à la dizaine de secondes, puis à la minute et à l'heure", () => {
    expect(readingAge(0)).toBe("moins de 10 s");
    expect(readingAge(9.9)).toBe("moins de 10 s");
    expect(readingAge(47)).toBe("40 s");
    expect(readingAge(60)).toBe("1 min");
    expect(readingAge(3599)).toBe("59 min");
    expect(readingAge(3600)).toBe("1 h");
    expect(readingAge(9000)).toBe("2 h");
  });
});
