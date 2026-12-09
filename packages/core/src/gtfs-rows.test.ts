import { describe, expect, it } from "vitest";
import { toGtfsRow } from "./gtfs-rows.ts";

describe("toGtfsRow", () => {
  it("convertit un horaire et ses valeurs par défaut", () => {
    const row = toGtfsRow.stop_times({
      trip_id: "TCAR:10005",
      arrival_time: "",
      departure_time: "25:10:00",
      stop_id: "TCAR:RIBOU3",
      stop_sequence: "1",
      pickup_type: "",
    });
    expect(row).toEqual({
      tripId: "TCAR:10005",
      stopId: "TCAR:RIBOU3",
      stopSequence: 1,
      arrivalTime: null,
      departureTime: 25 * 3600 + 10 * 60,
      pickupType: 0,
      dropOffType: 0,
    });
  });

  it("normalise les couleurs de ligne et applique les couleurs par défaut", () => {
    const row = toGtfsRow.routes({
      route_id: "TCAR:01",
      agency_id: "TCAR",
      route_short_name: "F1",
      route_long_name: "Plaine de la Ronce <> Stade Diochon",
      route_type: "3",
      route_color: "e6007e",
    });
    expect(row.color).toBe("#E6007E");
    expect(row.textColor).toBe("#000000");
  });

  it("convertit un point de shape", () => {
    const row = toGtfsRow.shapes({
      shape_id: "TAE:4708$AAF$9",
      shape_pt_lat: "49.2883835",
      shape_pt_lon: "1.017749",
      shape_pt_sequence: "1",
      shape_dist_traveled: "0",
    });
    expect(row).toEqual({ shapeId: "TAE:4708$AAF$9", lat: 49.2883835, lon: 1.017749, sequence: 1 });
  });

  it("distingue zone d'arrêt et quai", () => {
    const zone = toGtfsRow.stops({
      stop_id: "TCAR:ST:TARTS",
      stop_name: "Théâtre des Arts",
      stop_lat: "49.439506",
      stop_lon: "1.089813",
      location_type: "1",
    });
    const quai = toGtfsRow.stops({
      stop_id: "TCAR:TARTS1",
      stop_name: "Théâtre des Arts",
      stop_lat: "49.440097",
      stop_lon: "1.089466",
      parent_station: "TCAR:ST:TARTS",
    });
    expect(zone).toMatchObject({ locationType: 1, parentStation: null, lat: 49.439506 });
    expect(quai).toMatchObject({ locationType: 0, parentStation: "TCAR:ST:TARTS" });
  });

  it("lit la période de feed_info, dont les dates sont facultatives", () => {
    const record = {
      feed_publisher_name: "CITYWAY",
      feed_start_date: "20261202",
      feed_end_date: "20270829",
    };
    expect(toGtfsRow.feed_info(record)).toMatchObject({
      startDate: "20261202",
      endDate: "20270829",
    });
    expect(
      toGtfsRow.feed_info({ ...record, feed_start_date: "", feed_end_date: undefined }),
    ).toMatchObject({ startDate: null, endDate: null });
    expect(() => toGtfsRow.feed_info({ ...record, feed_end_date: "2027-08-29" })).toThrow(
      "feed_end_date",
    );
    expect(() => toGtfsRow.feed_info({ ...record, feed_end_date: "20261201" })).toThrow(
      "« feed_end_date » précède « feed_start_date »",
    );
    expect(toGtfsRow.feed_info({ ...record, feed_start_date: "" })).toMatchObject({
      startDate: null,
      endDate: "20270829",
    });
  });

  it("lit le sens d'un trajet", () => {
    const base = { trip_id: "T", route_id: "R", service_id: "S" };
    expect(toGtfsRow.trips({ ...base, direction_id: "1" }).directionId).toBe(1);
    expect(toGtfsRow.trips(base).directionId).toBeNull();
    expect(() => toGtfsRow.trips({ ...base, direction_id: "2" })).toThrow("direction_id");
  });

  it("lit les jours de circulation d'un service régulier", () => {
    const row = toGtfsRow.calendar({
      service_id: "S",
      monday: "1",
      tuesday: "1",
      wednesday: "1",
      thursday: "1",
      friday: "1",
      saturday: "0",
      sunday: "0",
      start_date: "20261202",
      end_date: "20270829",
    });
    expect(row).toEqual({
      serviceId: "S",
      weekdays: [false, true, true, true, true, true, false],
      startDate: "20261202",
      endDate: "20270829",
    });
  });

  it("rejette une période de service qui finit avant de commencer", () => {
    const week = { monday: "1", tuesday: "1", wednesday: "1", thursday: "1", friday: "1" };
    expect(() =>
      toGtfsRow.calendar({
        service_id: "S",
        ...week,
        saturday: "0",
        sunday: "0",
        start_date: "20270101",
        end_date: "20261231",
      }),
    ).toThrow("end_date");
  });

  it("signale un champ obligatoire manquant", () => {
    expect(() => toGtfsRow.calendar_dates({ service_id: "S", exception_type: "1" })).toThrow(
      "champ obligatoire « date » manquant",
    );
  });

  it.each([
    ["date", { service_id: "S", date: "2026-12-08", exception_type: "1" }],
    ["date", { service_id: "S", date: "20261399", exception_type: "1" }],
    ["exception_type", { service_id: "S", date: "20261208", exception_type: "3" }],
  ])("rejette une valeur mal formée de « %s »", (field, record) => {
    expect(() => toGtfsRow.calendar_dates(record)).toThrow(field);
  });
});
