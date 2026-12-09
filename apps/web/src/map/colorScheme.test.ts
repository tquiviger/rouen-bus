import { describe, expect, it } from "vitest";
import { colorScheme } from "./colorScheme.ts";

describe("colorScheme", () => {
  it("suit le réglage du système", () => {
    expect(colorScheme(undefined, true)).toBe("dark");
    expect(colorScheme(undefined, false)).toBe("light");
  });

  it("obéit à data-theme, comme tokens.css", () => {
    expect(colorScheme("light", true)).toBe("light");
    expect(colorScheme("dark", false)).toBe("dark");
  });

  it("ignore une valeur inconnue de data-theme", () => {
    expect(colorScheme("sepia", true)).toBe("dark");
  });
});
