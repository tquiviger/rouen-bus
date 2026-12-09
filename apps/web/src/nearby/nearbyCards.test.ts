import type { SearchIndex, StopRealtime } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import searchIndex from "../search/searchIndex.fixture.json" with { type: "json" };
import { createRealtimePoller, type ServedRealtime } from "../stop/livePolling.ts";
import { createStopAreaFeeds, type StopAreaState } from "../stop/stopAreaFeeds.ts";
import type { StopBoard, TimedDeparture } from "../stop/stopBoard.ts";
import type { StopData } from "../stop/stopData.ts";
import { NEARBY_DEPARTURES, nearbyCards, nearbyStopAreaIds } from "./nearbyCards.ts";
import { nearbyView } from "./nearbyView.ts";

const index = searchIndex as unknown as SearchIndex;
const results = (lat: number, lon: number) =>
  nearbyView(
    { status: "located", position: { lat, lon, accuracy: 10 }, refreshed: false },
    { status: "ready", index, search: () => [] },
  );
// Rouen puis Elbeuf : aucune zone d'arrêt commune.
const theatre = results(49.43902, 1.08881);
const elbeuf = results(49.29094, 1.00709);

const ready = (count: number): StopAreaState => ({
  status: "ready",
  departures: { stopAreaId: "x", services: [], groups: [] },
  board: {
    lines: [],
    byTime: Array.from({ length: count }, (_, i) => ({ tripId: `t${i}` }) as TimedDeparture),
    status: "running",
  } as StopBoard,
  realtime: "live",
});

describe("cartes des arrêts à proximité", () => {
  it("suit les zones de la liste affichée, et aucune avant les résultats", () => {
    expect(nearbyStopAreaIds({ kind: "prompt" })).toEqual([]);
    expect(nearbyStopAreaIds(results(48.8566, 2.3522))).toEqual([]);
    const ids = nearbyStopAreaIds(theatre);
    expect(ids[0]).toBe("tcar-st-tarts");
    expect(ids.length).toBeLessThanOrEqual(5);
  });

  it("garde l'ordre des distances et montre quatre passages au plus par zone", () => {
    if (theatre.kind !== "results" || theatre.nearby.kind === "outside") throw new Error();
    const [first, second, third, fourth] = theatre.nearby.stopAreas;
    if (!first || !second || !third || !fourth) throw new Error("Extrait trop petit");
    const cards = nearbyCards(
      [first, second, third, fourth],
      new Map<string, StopAreaState>([
        [first.stopArea.id, ready(7)],
        [second.stopArea.id, { status: "error", failure: "network" }],
        [third.stopArea.id, { status: "notFound" }],
      ]),
    );

    expect(cards.map((card) => card.stopArea.id)).toEqual(
      [first, second, third, fourth].map((nearby) => nearby.stopArea.id),
    );
    expect(cards.map((card) => card.status)).toEqual(["ready", "error", "unavailable", "loading"]);
    const [shown] = cards;
    expect(shown?.status === "ready" && shown.departures).toHaveLength(NEARBY_DEPARTURES);
    expect(shown?.status === "ready" && shown.realtime).toBe("live");
  });
});

describe("nouvelle position", () => {
  const realtime = (stopAreaId: string): ServedRealtime => ({
    response: {
      stop_area_id: stopAreaId,
      generated_at: 0,
      feeds: [],
      passages: [],
      cancelled_trips: [],
    } as unknown as StopRealtime,
    ageSeconds: 0,
  });

  it("arrête le sondage des zones sorties de la liste et ignore leurs réponses tardives", async () => {
    const pending = new Map<string, (served: ServedRealtime) => void>();
    const published: string[] = [];
    const requested: string[] = [];
    const feeds = createStopAreaFeeds({
      load: () => new Promise<StopData>(() => {}),
      poll: (id) =>
        createRealtimePoller(
          () =>
            new Promise<ServedRealtime>((resolve) => {
              requested.push(id);
              pending.set(id, resolve);
            }),
          () => published.push(id),
        ),
      onLoaded: () => {},
      onRemoved: () => {},
      onLoading: () => {},
    });
    const known = new Set(index.stopAreas.map((area) => area.id));
    const before = nearbyStopAreaIds(theatre);
    const after = nearbyStopAreaIds(elbeuf);
    expect(after.filter((id) => before.includes(id))).toEqual([]);

    feeds.sync(before, known);
    expect(requested).toEqual(before);
    feeds.sync(after, known);
    for (const id of before) pending.get(id)?.(realtime(id));
    await new Promise((resolve) => setTimeout(resolve));
    expect(published).toEqual([]);

    requested.length = 0;
    feeds.tick();
    expect(requested).toEqual(after);
    for (const id of after) pending.get(id)?.(realtime(id));
    await new Promise((resolve) => setTimeout(resolve));
    expect(published).toEqual(after);
  });
});
