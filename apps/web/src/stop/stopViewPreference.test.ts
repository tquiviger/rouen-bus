import { describe, expect, it } from "vitest";
import { readStopView, writeStopView } from "./stopViewPreference.ts";

function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
  };
}

const unavailable: Pick<Storage, "getItem" | "setItem"> = {
  getItem: () => {
    throw new DOMException("Accès refusé", "SecurityError");
  },
  setItem: () => {
    throw new DOMException("Quota dépassé", "QuotaExceededError");
  },
};

describe("onglet mémorisé de la page arrêt", () => {
  it("ouvre « Par ligne » la première fois", () => {
    expect(readStopView(memoryStorage())).toBe("line");
  });

  it("rouvre le dernier onglet choisi", () => {
    const storage = memoryStorage();
    writeStopView(storage, "hour");
    expect(readStopView(storage)).toBe("hour");
  });

  it("ignore une valeur inconnue", () => {
    const storage = memoryStorage();
    storage.setItem("rouen-bus:stop-view", "carte");
    expect(readStopView(storage)).toBe("line");
  });

  it("tolère un stockage absent ou refusé", () => {
    expect(readStopView(undefined)).toBe("line");
    expect(readStopView(unavailable)).toBe("line");
    expect(() => writeStopView(unavailable, "hour")).not.toThrow();
    expect(() => writeStopView(undefined, "hour")).not.toThrow();
  });
});
