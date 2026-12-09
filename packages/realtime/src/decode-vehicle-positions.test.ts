import { readFileSync } from "node:fs";
import { PbfWriter } from "pbf";
import { describe, expect, it } from "vitest";
import { decodeVehiclePositions } from "./decode-vehicle-positions.ts";

function fixture(name: string): Uint8Array {
  return readFileSync(new URL(`../fixtures/${name}.pb`, import.meta.url));
}

interface WrittenVehicle {
  vehicleId?: string;
  tripId: string;
  routeId: string;
  directionId?: number;
  position?: { lat?: number; lon?: number; bearing?: number };
  timestamp?: number;
  currentStopSequence?: number;
  currentStatus?: number;
  stopId?: string;
}

/** Flux VehiclePositions écrit à la main, champs omis comme le fait le protobuf. */
function vehicleFeed(timestamp: number, vehicles: readonly WrittenVehicle[]): Uint8Array {
  const pbf = new PbfWriter();
  pbf.writeMessage(1, (_: null, header: PbfWriter) => header.writeVarintField(3, timestamp), null);
  for (const vehicle of vehicles) {
    pbf.writeMessage(
      2,
      (_: null, entity: PbfWriter) => {
        entity.writeStringField(1, `E-${vehicle.tripId}`);
        entity.writeMessage(4, writeVehicle, vehicle);
      },
      null,
    );
  }
  return pbf.finish();
}

function writeVehicle(vehicle: WrittenVehicle, pbf: PbfWriter): void {
  pbf.writeMessage(
    1,
    (_: null, trip: PbfWriter) => {
      trip.writeStringField(1, vehicle.tripId);
      trip.writeStringField(5, vehicle.routeId);
      if (vehicle.directionId !== undefined) trip.writeVarintField(6, vehicle.directionId);
    },
    null,
  );
  const { position } = vehicle;
  if (position) {
    pbf.writeMessage(
      2,
      (_: null, w: PbfWriter) => {
        if (position.lat !== undefined) w.writeFloatField(1, position.lat);
        if (position.lon !== undefined) w.writeFloatField(2, position.lon);
        if (position.bearing !== undefined) w.writeFloatField(3, position.bearing);
      },
      null,
    );
  }
  if (vehicle.currentStopSequence !== undefined) {
    pbf.writeVarintField(3, vehicle.currentStopSequence);
  }
  if (vehicle.currentStatus !== undefined) pbf.writeVarintField(4, vehicle.currentStatus);
  if (vehicle.timestamp !== undefined) pbf.writeVarintField(5, vehicle.timestamp);
  if (vehicle.stopId !== undefined) pbf.writeStringField(7, vehicle.stopId);
  if (vehicle.vehicleId !== undefined) {
    const id = vehicle.vehicleId;
    pbf.writeMessage(8, (_: null, w: PbfWriter) => w.writeStringField(1, id), null);
  }
}

describe("decodeVehiclePositions", () => {
  it("lit l'horodatage et les positions du flux TCAR", () => {
    const feed = decodeVehiclePositions(fixture("tcar-vehicles"));

    expect(feed.timestamp).toBe(1796755870);
    expect(feed.vehicles).toHaveLength(151);
    expect(feed.vehicles[0]).toEqual({
      vehicleId: "TCAR:Vehicle::5212:LOC",
      tripId: "TCAR:10065",
      routeId: "TCAR:04",
      directionId: 1,
      lat: expect.closeTo(49.44943, 5),
      lon: expect.closeTo(1.0476, 4),
      bearing: 144,
      timestamp: 1796755866,
      stopId: "TCAR:HFREV",
      currentStopSequence: 31,
      currentStatus: "IN_TRANSIT_TO",
    });
    expect(feed.vehicles.filter((vehicle) => vehicle.routeId === "TCAR:90")).toHaveLength(22);
  });

  it("lit le quai courant de chaque véhicule TCAR, statut absent lu « en route vers »", () => {
    const { vehicles } = decodeVehiclePositions(fixture("tcar-vehicles"));

    expect(vehicles.every((vehicle) => vehicle.stopId !== null)).toBe(true);
    // Seuls 13 véhicules publient un statut, tous STOPPED_AT.
    expect(vehicles.filter((vehicle) => vehicle.currentStatus === "STOPPED_AT")).toHaveLength(13);
    expect(vehicles.filter((vehicle) => vehicle.currentStatus === "IN_TRANSIT_TO")).toHaveLength(
      138,
    );
    expect(vehicles[2]).toMatchObject({
      tripId: "TCAR:10693",
      stopId: "TCAR:TART8",
      currentStopSequence: 1,
      currentStatus: "STOPPED_AT",
    });
  });

  it("lit un sens absent comme 0", () => {
    const feed = decodeVehiclePositions(fixture("tcar-vehicles"));

    expect(feed.vehicles[1]).toMatchObject({ tripId: "TCAR:9742", directionId: 0 });
    expect(
      decodeVehiclePositions(
        vehicleFeed(1796755840, [
          { tripId: "T1", routeId: "R1", position: { lat: 49.4, lon: 1.1, bearing: 90 } },
        ]),
      ).vehicles[0]?.directionId,
    ).toBe(0);
  });

  it("donne un cap null quand le flux ne le publie pas", () => {
    const feed = decodeVehiclePositions(fixture("tcar-vehicles"));
    const withoutBearing = feed.vehicles.filter((vehicle) => vehicle.bearing === null);

    expect(withoutBearing.map((vehicle) => vehicle.vehicleId)).toEqual([
      "TCAR:Vehicle::3114:LOC",
      "TCAR:Vehicle::6205:LOC",
    ]);
  });

  it("lit le flux TNI vide, réduit à son en-tête", () => {
    expect(decodeVehiclePositions(fixture("tni-vehicles"))).toEqual({
      timestamp: 1796755840,
      vehicles: [],
    });
  });

  it("lit un flux TNI avec des véhicules et ignore ceux sans position", () => {
    const feed = decodeVehiclePositions(
      vehicleFeed(1796755840, [
        {
          vehicleId: "TNI:Vehicle::12",
          tripId: "TNI:4401",
          routeId: "TNI:F6",
          directionId: 1,
          position: { lat: 49.375, lon: 1.0, bearing: 270 },
          timestamp: 1796755830,
          currentStopSequence: 12,
          // INCOMING_AT, absent des relevés TCAR.
          currentStatus: 0,
          stopId: "TNI:ELB12",
        },
        { tripId: "TNI:4402", routeId: "TNI:F6", timestamp: 1796755830 },
      ]),
    );

    expect(feed.vehicles).toEqual([
      {
        vehicleId: "TNI:Vehicle::12",
        tripId: "TNI:4401",
        routeId: "TNI:F6",
        directionId: 1,
        lat: 49.375,
        lon: 1,
        bearing: 270,
        timestamp: 1796755830,
        stopId: "TNI:ELB12",
        currentStopSequence: 12,
        currentStatus: "INCOMING_AT",
      },
    ]);
  });

  it("ignore une position sans latitude ou sans longitude", () => {
    const feed = decodeVehiclePositions(
      vehicleFeed(1796755840, [
        { tripId: "T1", routeId: "R1", position: { lat: 49.4 } },
        { tripId: "T2", routeId: "R1", position: { lon: 1.1 } },
      ]),
    );

    expect(feed.vehicles).toEqual([]);
  });

  it("identifie un véhicule sans identifiant par son entité, unique dans le flux", () => {
    const feed = decodeVehiclePositions(
      vehicleFeed(1796755840, [
        { tripId: "T1", routeId: "R1", position: { lat: 49.4, lon: 1.1 } },
        { tripId: "T2", routeId: "R1", position: { lat: 49.4, lon: 1.1 } },
      ]),
    );

    expect(feed.vehicles.map((vehicle) => vehicle.vehicleId)).toEqual(["E-T1", "E-T2"]);
  });

  it("donne un quai null à un véhicule sans quai courant", () => {
    const [vehicle] = decodeVehiclePositions(
      vehicleFeed(1796755840, [{ tripId: "T1", routeId: "R1", position: { lat: 49.4, lon: 1.1 } }]),
    ).vehicles;

    expect(vehicle).toMatchObject({
      stopId: null,
      currentStopSequence: null,
      currentStatus: "IN_TRANSIT_TO",
    });
  });

  it("lit un flux vide", () => {
    expect(decodeVehiclePositions(new Uint8Array())).toEqual({ timestamp: null, vehicles: [] });
  });
});
