import { describe, expect, it } from "vitest";
import { geolocationSupport, isGeolocationAvailable } from "./geolocationSupport.ts";

describe("geolocationSupport", () => {
  it("distingue le contexte non sécurisé du navigateur sans géolocalisation", () => {
    expect(geolocationSupport({ isSecureContext: true, navigator: { geolocation: {} } })).toBe(
      "available",
    );
    expect(geolocationSupport({ isSecureContext: false, navigator: { geolocation: {} } })).toBe(
      "insecure",
    );
    expect(geolocationSupport({ isSecureContext: true, navigator: {} })).toBe("missing");
    expect(geolocationSupport({})).toBe("insecure");
  });
});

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
