import { describe, expect, it, vi } from "vitest";
import { type RegisterEnv, registerServiceWorker } from "./register.ts";

function env(overrides: Partial<RegisterEnv> = {}) {
  let loadListener: (() => void) | undefined;
  const registration = {} as ServiceWorkerRegistration;
  const register = vi.fn(async () => registration);
  const onRegistered = vi.fn();
  const value: RegisterEnv = {
    enabled: true,
    container: { register },
    loaded: () => false,
    onLoad: (listener) => {
      loadListener = listener;
    },
    onRegistered,
    ...overrides,
  };
  return { value, register, registration, onRegistered, fireLoad: () => loadListener?.() };
}

describe("registerServiceWorker", () => {
  it("attend l'événement load pour enregistrer /sw.js", () => {
    const { value, register, fireLoad } = env();
    registerServiceWorker(value);
    expect(register).not.toHaveBeenCalled();
    fireLoad();
    expect(register).toHaveBeenCalledWith("/sw.js");
  });

  it("enregistre tout de suite quand la page est déjà chargée", () => {
    const { value, register } = env({ loaded: () => true });
    registerServiceWorker(value);
    expect(register).toHaveBeenCalledOnce();
  });

  it("transmet l'enregistrement obtenu", async () => {
    const { value, registration, onRegistered } = env({ loaded: () => true });
    registerServiceWorker(value);
    await vi.waitFor(() => expect(onRegistered).toHaveBeenCalledWith(registration));
  });

  it("n'enregistre rien en développement", () => {
    const { value, register, fireLoad } = env({ enabled: false, loaded: () => true });
    registerServiceWorker(value);
    fireLoad();
    expect(register).not.toHaveBeenCalled();
  });

  it("ne fait rien sans prise en charge des service workers", () => {
    const { value, fireLoad } = env({ container: undefined });
    expect(() => {
      registerServiceWorker(value);
      fireLoad();
    }).not.toThrow();
  });

  it("ignore un échec d'enregistrement", async () => {
    const unhandled: unknown[] = [];
    const record = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", record);
    try {
      // Pas de vi.fn : il suit la promesse rendue et la marquerait comme traitée.
      let calls = 0;
      const register = () => {
        calls += 1;
        return Promise.reject(new Error("refusé"));
      };
      const { value } = env({ container: { register }, loaded: () => true });
      registerServiceWorker(value);
      expect(calls).toBe(1);
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", record);
    }
  });

  it("ignore une exception levée par onRegistered", async () => {
    const unhandled: unknown[] = [];
    const record = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", record);
    try {
      const { value } = env({
        loaded: () => true,
        onRegistered: () => {
          throw new Error("échec du branchement");
        },
      });
      registerServiceWorker(value);
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", record);
    }
  });
});
