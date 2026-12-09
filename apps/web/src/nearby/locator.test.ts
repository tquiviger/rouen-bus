import { afterEach, describe, expect, it, vi } from "vitest";
import {
  browserGeolocation,
  createLocator,
  type GeolocationEnv,
  type PositionError,
  type UserPosition,
} from "./locator.ts";

const here: UserPosition = { lat: 49.44, lon: 1.09, accuracy: 20 };
const moved: UserPosition = { ...here, lat: 49.45 };

/** Navigateur factice : chaque lecture attend que le test la résolve. */
function fakeGeolocation(initial: PermissionState | "unsupported" = "prompt") {
  let permission = initial;
  const changeListeners: ((state: PermissionState) => void)[] = [];
  const reads: {
    succeed: (position: UserPosition) => void;
    fail: (error: PositionError) => void;
    options: PositionOptions;
  }[] = [];
  const env: GeolocationEnv = {
    permissionState:
      initial === "unsupported" ? null : () => Promise.resolve(permission as PermissionState),
    onPermissionChange:
      initial === "unsupported" ? null : (listener) => changeListeners.push(listener),
    getCurrentPosition: (succeed, fail, options) => reads.push({ succeed, fail, options }),
  };
  /** L'usager change l'autorisation dans les réglages du navigateur. */
  const setPermission = (next: PermissionState) => {
    permission = next;
    for (const listener of changeListeners) listener(next);
  };
  /** Changement fait pendant que l'écran était fermé : aucun événement reçu. */
  const setPermissionSilently = (next: PermissionState) => {
    permission = next;
  };
  return { env, reads, setPermission, setPermissionSilently, changeListeners };
}

const flush = () => new Promise((resolve) => setTimeout(resolve));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("createLocator", () => {
  it("ne demande pas la position à l'ouverture sans autorisation accordée", async () => {
    const { env, reads } = fakeGeolocation("prompt");
    const locator = createLocator(env);
    locator.start();
    expect(locator.getState()).toEqual({ status: "checking" });
    await flush();
    expect(locator.getState()).toEqual({ status: "idle" });
    expect(reads).toHaveLength(0);
  });

  it("attend l'action de l'usager quand l'API Permissions manque", async () => {
    const { env, reads } = fakeGeolocation("unsupported");
    const locator = createLocator(env);
    locator.start();
    await flush();
    expect(locator.getState()).toEqual({ status: "idle" });
    expect(reads).toHaveLength(0);
  });

  it("attend l'action de l'usager quand la requête de l'API Permissions échoue", async () => {
    const locator = createLocator({
      permissionState: () => Promise.reject(new TypeError("geolocation inconnu")),
      onPermissionChange: null,
      getCurrentPosition: () => {},
    });
    locator.start();
    await flush();
    expect(locator.getState()).toEqual({ status: "idle" });
  });

  it("localise dès l'ouverture quand l'autorisation est déjà accordée", async () => {
    const { env, reads } = fakeGeolocation("granted");
    const locator = createLocator(env);
    locator.start();
    await flush();
    expect(locator.getState()).toEqual({ status: "locating", position: null });
    reads[0]?.succeed(here);
    expect(locator.getState()).toEqual({ status: "located", position: here, refreshed: false });
  });

  it("dit d'emblée la géolocalisation refusée quand l'autorisation l'est déjà", async () => {
    const { env, reads } = fakeGeolocation("denied");
    const locator = createLocator(env);
    locator.start();
    await flush();
    expect(locator.getState()).toEqual({ status: "denied", position: null, requested: false });
    expect(reads).toHaveLength(0);
  });

  it("demande une seule lecture sur action, sans GPS, avec délai et cache bornés", () => {
    const { env, reads } = fakeGeolocation();
    const locator = createLocator(env);
    locator.locate();
    locator.locate();
    expect(reads).toHaveLength(1);
    expect(reads[0]?.options).toEqual({
      enableHighAccuracy: false,
      timeout: 10_000,
      maximumAge: 10_000,
    });
  });

  it.each<PositionError>(["denied", "unavailable", "timeout"])(
    "rend l'échec « %s » de la lecture",
    (error) => {
      const { env, reads } = fakeGeolocation();
      const locator = createLocator(env);
      locator.locate();
      reads[0]?.fail(error);
      expect(locator.getState()).toEqual({ status: error, position: null, requested: true });
    },
  );

  it("distingue l'échec d'une lecture lancée à l'ouverture de celui d'un geste de l'usager", async () => {
    const { env, reads } = fakeGeolocation("granted");
    const locator = createLocator(env);
    locator.start();
    await flush();
    reads[0]?.fail("unavailable");
    expect(locator.getState()).toEqual({ status: "unavailable", position: null, requested: false });
    locator.locate();
    reads[1]?.fail("unavailable");
    expect(locator.getState()).toEqual({ status: "unavailable", position: null, requested: true });
  });

  it("traite en geste de l'usager l'appui pendant une lecture lancée à l'ouverture", async () => {
    const { env, reads } = fakeGeolocation("granted");
    const locator = createLocator(env);
    locator.start();
    await flush();
    locator.locate();
    expect(reads).toHaveLength(1);
    reads[0]?.fail("timeout");
    expect(locator.getState()).toEqual({ status: "timeout", position: null, requested: true });
  });

  it("garde la position pour la session : un nouvel écran ne relit rien", async () => {
    const { env, reads } = fakeGeolocation("granted");
    const locator = createLocator(env);
    locator.start();
    await flush();
    reads[0]?.succeed(here);
    locator.start();
    await flush();
    expect(reads).toHaveLength(1);
    expect(locator.getState()).toEqual({ status: "located", position: here, refreshed: false });
  });

  it("relit la position quand l'usager l'actualise, et prévient ses abonnés", () => {
    const { env, reads } = fakeGeolocation();
    const locator = createLocator(env);
    const seen: string[] = [];
    locator.subscribe(() => seen.push(locator.getState().status));
    locator.locate();
    reads[0]?.succeed(here);
    locator.locate();
    expect(locator.getState()).toEqual({ status: "locating", position: here });
    reads[1]?.succeed(moved);
    expect(locator.getState()).toEqual({ status: "located", position: moved, refreshed: true });
    expect(seen).toEqual(["locating", "located", "locating", "located"]);
  });

  it("garde la dernière position quand une actualisation échoue", () => {
    const { env, reads } = fakeGeolocation();
    const locator = createLocator(env);
    locator.locate();
    reads[0]?.succeed(here);
    locator.locate();
    reads[1]?.fail("unavailable");
    expect(locator.getState()).toEqual({ status: "unavailable", position: here, requested: true });
  });

  it("ignore une autorisation accordée qui arrive après une demande de l'usager", async () => {
    const { env, reads } = fakeGeolocation("granted");
    const locator = createLocator(env);
    locator.start();
    locator.locate();
    await flush();
    expect(reads).toHaveLength(1);
  });

  it("relit l'autorisation à chaque ouverture tant qu'aucune position n'est connue", async () => {
    const { env, reads, setPermissionSilently } = fakeGeolocation("prompt");
    const locator = createLocator(env);
    locator.locate();
    reads[0]?.fail("denied");
    // Réactivée dans les réglages pendant que l'écran était fermé : pas d'événement reçu.
    setPermissionSilently("granted");
    locator.start();
    expect(locator.getState()).toEqual({ status: "denied", position: null, requested: true });
    await flush();
    expect(reads).toHaveLength(2);
  });

  it("suit les changements d'autorisation faits dans les réglages", async () => {
    const { env, reads, setPermission, changeListeners } = fakeGeolocation("denied");
    const locator = createLocator(env);
    locator.start();
    await flush();
    locator.start();
    await flush();
    expect(changeListeners).toHaveLength(1);
    setPermission("granted");
    expect(locator.getState()).toEqual({ status: "locating", position: null });
    reads[0]?.succeed(here);
    setPermission("denied");
    expect(locator.getState()).toEqual({ status: "located", position: here, refreshed: false });
  });

  it("ne reste pas en recherche quand le navigateur ne rappelle jamais", () => {
    vi.useFakeTimers();
    const { env, reads } = fakeGeolocation();
    const locator = createLocator(env);
    locator.locate();
    vi.advanceTimersByTime(14_999);
    expect(locator.getState().status).toBe("locating");
    vi.advanceTimersByTime(1);
    expect(locator.getState()).toEqual({ status: "timeout", position: null, requested: true });
    // Réponse tardive de la lecture abandonnée : ignorée, une nouvelle lecture est possible.
    reads[0]?.succeed(here);
    expect(locator.getState().status).toBe("timeout");
    locator.locate();
    expect(reads).toHaveLength(2);
    reads[0]?.fail("denied");
    expect(locator.getState().status).toBe("locating");
  });
});

describe("browserGeolocation", () => {
  const fail = vi.fn();
  const read = (navigator: object) => {
    vi.stubGlobal("navigator", navigator);
    fail.mockClear();
    browserGeolocation().getCurrentPosition(() => {}, fail, {});
    return fail.mock.calls;
  };

  it("rend la position indisponible sans géolocalisation", () => {
    expect(read({})).toEqual([["unavailable"]]);
  });

  it("rend la position indisponible quand la lecture lève une exception", () => {
    const geolocation = {
      getCurrentPosition: () => {
        throw new Error("bloquée par la politique du document");
      },
    };
    expect(read({ geolocation })).toEqual([["unavailable"]]);
  });
});
