import { describe, expect, it } from "vitest";
import { isGeolocationAvailable } from "./geolocationSupport.ts";

describe("isGeolocationAvailable", () => {
  it("exige la géolocalisation dans un contexte sécurisé", () => {
    expect(isGeolocationAvailable({ isSecureContext: true, navigator: { geolocation: {} } })).toBe(
      true,
    );
    expect(isGeolocationAvailable({ isSecureContext: false, navigator: { geolocation: {} } })).toBe(
      false,
    );
    expect(isGeolocationAvailable({ isSecureContext: true, navigator: {} })).toBe(false);
    expect(isGeolocationAvailable({})).toBe(false);
  });
});
