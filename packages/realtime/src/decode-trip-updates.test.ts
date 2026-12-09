import { readFileSync } from "node:fs";
import { PbfWriter } from "pbf";
import { describe, expect, it } from "vitest";
import { decodeTripUpdates } from "./decode-trip-updates.ts";

function fixture(name: string): Uint8Array {
  return readFileSync(new URL(`../fixtures/${name}.pb`, import.meta.url));
}

function writeEntity(_: null, pbf: PbfWriter): void {
  pbf.writeStringField(1, "E1");
  pbf.writeMessage(3, writeTripUpdate, null);
}

function writeTripUpdate(_: null, pbf: PbfWriter): void {
  pbf.writeMessage(1, (_trip: null, w: PbfWriter) => w.writeStringField(1, "T1"), null);
  pbf.writeMessage(2, writeStopTimeUpdate, null);
}

function writeStopTimeUpdate(_: null, pbf: PbfWriter): void {
  pbf.writeVarintField(1, 4);
  pbf.writeMessage(2, (_event: null, w: PbfWriter) => w.writeVarintField(1, 60), null);
  pbf.writeMessage(3, (_event: null, w: PbfWriter) => w.writeVarintField(2, 1796744300), null);
  pbf.writeStringField(4, "S1");
}

describe("decodeTripUpdates", () => {
  it("lit l'horodatage du flux et les passages temps réel de TCAR", () => {
    const feed = decodeTripUpdates(fixture("tcar"));

    expect(feed.timestamp).toBe(1796744230);
    expect(feed.stopTimeUpdates).toHaveLength(281);
    expect(feed.stopTimeUpdates.slice(0, 2)).toEqual([
      {
        tripId: "TCAR:10001",
        stopId: "TCAR:RIBOU3",
        stopSequence: 1,
        time: 1796743980,
        delay: null,
        skipped: false,
      },
      {
        tripId: "TCAR:10001",
        stopId: "TCAR:MIN2T",
        stopSequence: 2,
        time: 1796744226,
        delay: null,
        skipped: false,
      },
    ]);
  });

  it("garde les retards négatifs (avances) et les arrêts non desservis de TAE", () => {
    const feed = decodeTripUpdates(fixture("tae"));

    expect(feed.stopTimeUpdates[0]).toEqual({
      tripId: "TAE:RMAR6CZN",
      stopId: "TAE:3124",
      stopSequence: 2,
      time: 1796743539,
      delay: -21,
      skipped: false,
    });
    expect(feed.stopTimeUpdates).toContainEqual({
      tripId: "TAE:RMAR6CZV",
      stopId: "TAE:8147",
      stopSequence: 24,
      time: 1796743701,
      delay: 381,
      skipped: true,
    });
  });

  it("préfère l'heure de départ à l'heure d'arrivée", () => {
    const feed = decodeTripUpdates(fixture("tcar"));
    const dwelling = feed.stopTimeUpdates.find(
      (update) => update.tripId === "TCAR:10019" && update.stopSequence === 6,
    );

    expect(dwelling).toMatchObject({ stopId: "TCAR:COMME1", time: 1796742511, delay: 74 });
  });

  it("prend l'heure et le retard dans le même événement", () => {
    // Départ sans retard publié, arrivée avec retard : le retard de l'arrivée ne s'applique pas au départ.
    const pbf = new PbfWriter();
    pbf.writeMessage(2, writeEntity, null);

    expect(decodeTripUpdates(pbf.finish()).stopTimeUpdates).toEqual([
      {
        tripId: "T1",
        stopId: "S1",
        stopSequence: 4,
        time: 1796744300,
        delay: null,
        skipped: false,
      },
    ]);
  });

  it("lit un flux vide", () => {
    expect(decodeTripUpdates(new Uint8Array())).toEqual({ timestamp: null, stopTimeUpdates: [] });
  });
});
