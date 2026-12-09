import { buildServiceCalendar } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { buildServiceDates } from "./service-dates.ts";

describe("buildServiceDates", () => {
  it("associe à chaque service ses dates de circulation, exceptions comprises", () => {
    const calendar = buildServiceCalendar(
      [
        {
          serviceId: "SAM",
          weekdays: [false, false, false, false, false, false, true],
          startDate: "20261205",
          endDate: "20261219",
        },
      ],
      [
        { serviceId: "SAM", date: "20261212", exceptionType: 2 },
        { serviceId: "NOEL", date: "20261225", exceptionType: 1 },
        { serviceId: "NOEL", date: "20261224", exceptionType: 1 },
      ],
    );

    expect(buildServiceDates(calendar, ["SAM", "NOEL", "ANNULE"])).toEqual({
      ANNULE: [],
      NOEL: ["20261224", "20261225"],
      SAM: ["20261205", "20261219"],
    });
  });
});
