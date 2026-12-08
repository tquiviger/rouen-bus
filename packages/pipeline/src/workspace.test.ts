import { parseGtfsTime } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";

describe("workspace", () => {
  it("importe la logique métier de @rouen-bus/core", () => {
    expect(parseGtfsTime("00:01:00")).toBe(60);
  });
});
