import type { LineVehicle, LineVehicles } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import type { RealtimeSnapshot } from "../stop/realtimeDisplay.ts";
import type { FocusDeparture, MapFocus } from "./mapFocus.ts";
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
  // Réponse reçue le 11 décembre 2026 à 08:00 à Rouen : seule l'horloge du client situe les
  // passages, les positions vieillissent depuis la réception.
  const MORNING = Date.parse("2026-12-11T07:00:00Z");
  const listedAt = (
    tripId: string,
    wait: string,
    kind: FocusDeparture["kind"],
    scheduledAt = "2026-12-11T07:10:00Z",
  ): FocusDeparture => ({ tripId, scheduledAt: new Date(scheduledAt), wait, kind });
  // Rames du sens 0 dans la fixture : TCAR:2759 (832), TCAR:2745 (846), TCAR:2803 (834).
  const departures: MapFocus["departures"] = [
    listedAt("TCAR:2759", "3 min", "realtime"),
    listedAt("TCAR:9999", "8 min", "realtime"),
    listedAt("TCAR:2745", "14 min", "theoretical"),
  ];
  // Noms tirés de l'index de recherche, comme ceux que passe la page arrêt.
  const stopAreaNames = new Map([
    ["tcar-st-tarts", "Théâtre des Arts"],
    ["tcar-st-bouli", "Boulingrin"],
  ]);
  const focusOn = (listed: MapFocus["departures"]): MapFocus => ({
    stopArea,
    departures: listed,
    stopAreaNames,
  });
  /** `metro` dont les véhicules des trajets donnés ont cette zone d'arrêt courante. */
  const withCurrentStops = (
    currentStops: Record<string, LineVehicle["current_stop"]>,
    response: LineVehicles = metro,
  ): LineVehicles => ({
    ...response,
    vehicles: response.vehicles.map((vehicle) => ({
      ...vehicle,
      current_stop: currentStops[vehicle.trip_id] ?? null,
    })),
  });
  const focused = (
    response: LineVehicles | null,
    listed: MapFocus["departures"] = departures,
    elapsedMs = 0,
    receivedAtMs = MORNING,
  ) =>
    vehicleDisplay(
      { response, receivedAtMs: response ? receivedAtMs : null, settled: true },
      receivedAtMs + elapsedMs,
      0,
      focusOn(listed),
    );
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
    // Réponse antérieure à #128, restée en cache : sans le champ, comme sans zone d'arrêt courante.
    expect(followed[0]?.vehicle?.current_stop).toBeNull();
  });

  it("situe le véhicule de chaque passage par sa zone d'arrêt courante, sous la carte", () => {
    const located = focused(
      withCurrentStops({
        "TCAR:2759": { stop_area_id: "tcar-st-bouli", status: "STOPPED_AT" },
        "TCAR:2745": { stop_area_id: "tcar-st-tarts", status: "IN_TRANSIT_TO" },
      }),
      [listedAt("TCAR:2759", "3 min", "realtime"), listedAt("TCAR:2745", "14 min", "theoretical")],
    );
    expect(located.summary.followed).toEqual([
      "3 min, à Boulingrin",
      "14 min, vers Théâtre des Arts",
    ]);
    const incoming = focused(
      withCurrentStops({ "TCAR:2759": { stop_area_id: "tcar-st-bouli", status: "INCOMING_AT" } }),
      [listedAt("TCAR:2759", "< 1 min", "realtime")],
    );
    expect(incoming.summary.followed).toEqual(["< 1 min, vers Boulingrin"]);
  });

  it("dit le véhicule localisé quand sa zone d'arrêt courante est inconnue, jamais son id", () => {
    const unnamed = focused(
      withCurrentStops({ "TCAR:2759": { stop_area_id: "tcar-st-ailleurs", status: "STOPPED_AT" } }),
    );
    // TCAR:2745 n'a pas de zone d'arrêt courante, TCAR:9999 n'a pas de véhicule.
    expect(unnamed.summary.followed).toEqual([
      "3 min, véhicule localisé",
      "8 min, véhicule non localisé",
      "14 min, véhicule localisé",
    ]);
  });

  it("dit qu'un passage sans véhicule est théorique, ou supprimé", () => {
    const unlocated = focused(metro, [
      listedAt("TCAR:9999", "8 min", "realtime"),
      listedAt("TCAR:9998", "25 min", "theoretical"),
      listedAt("TCAR:2759", "14:32", "cancelled"),
    ]);
    expect(unlocated.summary.followed).toEqual([
      "8 min, véhicule non localisé",
      "25 min, horaire théorique, véhicule non localisé",
      "14:32, supprimé",
    ]);
  });

  it("ne suit pas le véhicule d'un passage supprimé", () => {
    const shown = focused(metro, [listedAt("TCAR:2759", "14:32", "cancelled")]);
    expect(drawn(shown)).toEqual([]);
    expect(shown.followed[0]?.vehicle).toBeNull();
  });

  it("n'étiquette que le premier passage d'un trajet listé deux fois, fait par le même véhicule", () => {
    const loop = focused(metro, [
      listedAt("TCAR:2759", "3 min", "realtime"),
      listedAt("TCAR:2759", "25 min", "theoretical"),
    ]);
    expect(drawn(loop)).toEqual([["TCAR:Vehicle::832:LOC", "3 min"]]);
    expect(
      loop.followed.map(({ vehicle, labelled }) => [vehicle?.vehicle_id ?? null, labelled]),
    ).toEqual([
      ["TCAR:Vehicle::832:LOC", true],
      ["TCAR:Vehicle::832:LOC", false],
    ]);
    // Le même véhicule fera le second passage : le texte ne le dit pas absent de la carte.
    expect(loop.summary.followed).toEqual([
      "3 min, véhicule localisé",
      "25 min, véhicule localisé",
    ]);
  });

  it("donne le véhicule au second passage d'une boucle dont le premier est supprimé", () => {
    const loop = focused(metro, [
      listedAt("TCAR:2759", "3 min", "cancelled"),
      listedAt("TCAR:2759", "25 min", "theoretical", "2026-12-11T07:25:00Z"),
    ]);
    expect(drawn(loop)).toEqual([["TCAR:Vehicle::832:LOC", "25 min"]]);
    expect(
      loop.followed.map(({ vehicle, labelled }) => [vehicle?.vehicle_id ?? null, labelled]),
    ).toEqual([
      [null, false],
      ["TCAR:Vehicle::832:LOC", true],
    ]);
  });

  it("ne prête pas le véhicule d'aujourd'hui au même trajet de demain", () => {
    // Sens peu fréquent : le trajet est passé il y a 5 min, son véhicule roule encore.
    const tomorrow = focused(metro, [
      listedAt("TCAR:2745", "14 min", "theoretical"),
      listedAt("TCAR:2759", "demain 07:55", "theoretical", "2026-12-12T06:55:00Z"),
    ]);
    expect(drawn(tomorrow)).toEqual([["TCAR:Vehicle::846:LOC", "14 min"]]);
    expect(tomorrow.followed[1]?.vehicle).toBeNull();
  });

  it("ne prête pas, après minuit, le véhicule du trajet d'hier à celui de cette nuit", () => {
    // Ligne de nuit, 00:10 à Rouen le 12 décembre : la course de 24:00 d'hier roule encore, la
    // liste propose déjà celle de 24:00 cette nuit, dans près de 24 h.
    const night = focused(
      metro,
      [listedAt("TCAR:2759", "23:50", "theoretical", "2026-12-12T23:00:00Z")],
      0,
      Date.parse("2026-12-11T23:10:00Z"),
    );
    expect(drawn(night)).toEqual([]);
    expect(night.followed[0]?.vehicle).toBeNull();
  });

  it("garde la règle des 12 h un soir de passage à l'heure d'été", () => {
    // 23:30 à Rouen le 28 mars 2026 : le même trajet revient 23 h plus tard en temps réel.
    const lateEvening = Date.parse("2026-03-28T22:30:00Z");
    const at = (scheduledAt: string) =>
      focused(metro, [listedAt("TCAR:2759", "-", "realtime", scheduledAt)], 0, lateEvening)
        .followed[0]?.vehicle?.vehicle_id ?? null;
    expect(at("2026-03-28T22:50:00Z")).toBe("TCAR:Vehicle::832:LOC");
    expect(at("2026-03-29T21:50:00Z")).toBeNull();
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
      followed: [
        "3 min, véhicule localisé",
        "8 min, véhicule non localisé",
        "14 min, véhicule localisé",
      ],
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
      followed: [
        "3 min, véhicule localisé",
        "8 min, véhicule non localisé",
        "14 min, véhicule localisé",
      ],
    });
  });

  it("signale des positions incomplètes, comme la carte de la page ligne", () => {
    expect(focused({ ...metro, status: "stale" }, departures, 30_000).summary).toEqual({
      status: "Positions incomplètes, des véhicules peuvent manquer.",
      age: "Dernier relevé il y a 30 s.",
      followed: [
        "3 min, véhicule localisé",
        "8 min, véhicule non localisé",
        "14 min, véhicule localisé",
      ],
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
      followed: [],
    });
    expect(uncovered.followed.map(({ vehicle }) => vehicle)).toEqual([null, null, null]);
  });

  it("dit que les positions sont indisponibles et ne suit aucun véhicule", () => {
    const down = focused({ ...metro, status: "unavailable", feed: null, vehicles: [] });
    expect(down.summary).toEqual({
      status: "Positions des véhicules indisponibles.",
      age: "",
      followed: [],
    });
    expect(down.followed.map(({ vehicle }) => vehicle)).toEqual([null, null, null]);
    const pending = vehicleDisplay(snapshot(null, false), RECEIVED_AT, 0, focusOn(departures));
    expect(pending.summary).toEqual({ status: "", age: "", followed: [] });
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
