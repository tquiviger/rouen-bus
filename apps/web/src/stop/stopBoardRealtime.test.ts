import type { Line, ServiceDates, StopDepartures, StopRealtime } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { formatWait, wholeMinutes } from "../design/formatWait.ts";
import { createPredictions, type Predict } from "./realtimeJoin.ts";
import { createStopBoard, type UpcomingDeparture } from "./stopBoard.ts";
import fixture from "./stopRealtime.fixture.json" with { type: "json" };

// Théâtre des Arts le mardi 8 décembre 2026 : départs théoriques de 18:00 à 20:00 et réponse
// réelle de la fonction temps réel, générée à 18:12:03.
const realtime = fixture.realtime as StopRealtime;
const departures = fixture.departures as unknown as StopDepartures;
const boardAt = createStopBoard({
  departures,
  serviceDates: fixture.serviceDates as ServiceDates,
  lines: fixture.lines as Line[],
});
const now = new Date(realtime.generated_at * 1000);

/**
 * Attente affichée, « TR » pour un passage temps réel, suivi de son retard en minutes,
 * « supprimé » pour un passage supprimé.
 */
function shown(departure: UpcomingDeparture): string {
  const wait = formatWait(departure.realtimeAt ?? departure.scheduledAt, now);
  if (departure.cancelled) return `${wait} supprimé`;
  if (departure.realtimeAt === null) return wait;
  return `${wait} TR ${wholeMinutes(departure.scheduledAt, departure.realtimeAt)}`;
}

function rows(predict?: Predict) {
  return Object.fromEntries(
    boardAt(now, predict).lines.flatMap((block) =>
      block.rows.map((row) => [
        `${block.line.shortName} ${row.direction}`,
        row.departures.map(shown),
      ]),
    ),
  );
}

describe("createStopBoard avec le temps réel", () => {
  it("remplace l'horaire théorique par l'heure prévue et trie chaque sens par heure prévue", () => {
    expect(rows(createPredictions(realtime, departures))).toMatchObject({
      // 18:11 annoncé à 18:13:28, encore à venir malgré son horaire passé.
      "Métro 0": ["1 min TR 2", "3 min TR 0", "9 min TR 3"],
      // 18:14 annoncé en avance à 18:13:25, après le 18:11 en retard.
      "Métro 1": ["< 1 min TR 1", "1 min TR 0", "7 min TR 1"],
      // Le 18:12 annoncé à 18:12:00 est passé : il disparaît.
      "T1 0": ["4 min TR 0", "8 min", "12 min"],
      "T3 1": ["5 min", "12 min", "19 min"],
      "F9 1": ["7 min TR 0", "17 min TR 0", "32 min TR 0"],
    });
  });

  it("trie la vue « Par heure » par heure prévue, lignes et sens confondus", () => {
    const byTime = boardAt(now, createPredictions(realtime, departures)).byTime.slice(0, 7);

    expect(byTime.map((departure) => `${departure.line.shortName} ${shown(departure)}`)).toEqual([
      "Métro < 1 min TR 1",
      "T1 < 1 min",
      "F5 < 1 min TR 0",
      "T2 1 min TR 4",
      "Métro 1 min TR 0",
      "Métro 1 min TR 2",
      "T3 1 min TR 2",
    ]);
  });

  it("garde un passage supprimé à son horaire, marqué comme tel", () => {
    const predict = createPredictions(realtime, departures);
    const cancelling: Predict = (departure) =>
      departure.tripId === "TCAR:2272" ? { cancelled: true } : predict(departure);

    expect(rows(cancelling)["Métro 0"]).toEqual(["1 min TR 2", "2 min supprimé", "9 min TR 3"]);
  });

  it("garde les horaires théoriques sans temps réel", () => {
    expect(rows()["Métro 0"]).toEqual(["2 min", "5 min", "8 min"]);
  });
});
