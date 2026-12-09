import type { LatLon } from "@rouen-bus/core";

/** Position de l'usager. `accuracy` : rayon d'incertitude en mètres. */
export type UserPosition = LatLon & { accuracy: number };

export type PositionError = "denied" | "unavailable" | "timeout";

/**
 * « checking » : lecture de l'autorisation, sans demande. « idle » : rien ne part sans l'action
 * de l'usager. `position` d'une lecture en cours ou ratée : la dernière obtenue, gardée à l'écran.
 * `refreshed` : la position en remplace une autre. `requested` : l'échec suit un geste de l'usager,
 * pas une lecture lancée à l'ouverture ni un changement fait dans les réglages.
 */
export type LocatorState =
  | { status: "unchecked" }
  | { status: "checking" }
  | { status: "idle" }
  | { status: "locating"; position: UserPosition | null }
  | { status: "located"; position: UserPosition; refreshed: boolean }
  | { status: PositionError; position: UserPosition | null; requested: boolean };

export type GeolocationEnv = {
  /** État de l'autorisation, sans déclencher de demande. null sans API Permissions. */
  permissionState: (() => Promise<PermissionState>) | null;
  /** Changements faits par l'usager dans les réglages du navigateur. null sans API Permissions. */
  onPermissionChange: ((listener: (state: PermissionState) => void) => void) | null;
  getCurrentPosition: (
    succeed: (position: UserPosition) => void,
    fail: (error: PositionError) => void,
    options: PositionOptions,
  ) => void;
};

export type Locator = {
  getState: () => LocatorState;
  subscribe: (listener: () => void) => () => void;
  /**
   * À chaque ouverture de l'écran, tant qu'aucune position n'est connue : relit l'autorisation,
   * localise seulement si elle est accordée.
   */
  start: () => void;
  /** Une lecture de position, sur action de l'usager. */
  locate: () => void;
};

// Le rayon de 1 km n'a pas besoin du GPS, plus lent et plus gourmand.
const READ_OPTIONS = {
  enableHighAccuracy: false,
  timeout: 10_000,
  maximumAge: 10_000,
} satisfies PositionOptions;

/** Firefox ne rappelle jamais quand l'usager ferme la demande sans répondre. */
const WATCHDOG_MS = READ_OPTIONS.timeout + 5_000;

/** Garde la dernière position en mémoire : jamais dans le stockage, l'URL ni une requête. */
export function createLocator(env: GeolocationEnv): Locator {
  let state: LocatorState = { status: "unchecked" };
  const listeners = new Set<() => void>();
  const setState = (next: LocatorState) => {
    state = next;
    for (const listener of listeners) listener();
  };
  const lastPosition = (): UserPosition | null => ("position" in state ? state.position : null);
  // Seules la dernière lecture et la dernière vérification d'autorisation comptent.
  let requestId = 0;
  let checkId = 0;
  let watchingPermission = false;
  // Lu à l'échec : un appui pendant une lecture lancée à l'ouverture en fait un geste de l'usager.
  let requested = false;

  const locate = (byUser: boolean) => {
    if (state.status === "locating") {
      requested ||= byUser;
      return;
    }
    requested = byUser;
    const id = ++requestId;
    const previous = lastPosition();
    setState({ status: "locating", position: previous });
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    const settle = (next: LocatorState) => {
      if (id !== requestId || state.status !== "locating") return;
      clearTimeout(watchdog);
      setState(next);
    };
    watchdog = setTimeout(
      () => settle({ status: "timeout", position: previous, requested }),
      WATCHDOG_MS,
    );
    env.getCurrentPosition(
      (position) => settle({ status: "located", position, refreshed: previous !== null }),
      (error) => settle({ status: error, position: previous, requested }),
      READ_OPTIONS,
    );
  };

  const applyPermission = (permission: PermissionState) => {
    if (state.status === "locating" || state.status === "located") return;
    if (permission === "granted") locate(false);
    else if (permission === "denied") {
      setState({ status: "denied", position: lastPosition(), requested: false });
    } else if (state.status === "checking" || (state.status === "denied" && !lastPosition())) {
      setState({ status: "idle" });
    }
  };

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start: () => {
      if (state.status === "locating" || state.status === "located") return;
      if (env.permissionState === null) {
        if (state.status === "unchecked") setState({ status: "idle" });
        return;
      }
      if (state.status === "unchecked") setState({ status: "checking" });
      if (!watchingPermission && env.onPermissionChange !== null) {
        watchingPermission = true;
        env.onPermissionChange(applyPermission);
      }
      const id = ++checkId;
      env.permissionState().then(
        (permission) => {
          if (id === checkId) applyPermission(permission);
        },
        () => {
          if (state.status === "checking") setState({ status: "idle" });
        },
      );
    },
    locate: () => locate(true),
  };
}

const POSITION_ERRORS: Record<number, PositionError> = {
  1: "denied",
  2: "unavailable",
  3: "timeout",
};

const queryPermission = () => navigator.permissions.query({ name: "geolocation" });

/** Géolocalisation du navigateur, lue à l'appel : le module se charge aussi hors navigateur. */
export function browserGeolocation(): GeolocationEnv {
  const hasPermissions = typeof navigator.permissions?.query === "function";
  return {
    permissionState: hasPermissions ? () => queryPermission().then((status) => status.state) : null,
    onPermissionChange: hasPermissions
      ? (listener) => {
          queryPermission().then(
            (status) => status.addEventListener("change", () => listener(status.state)),
            () => {},
          );
        }
      : null,
    getCurrentPosition: (succeed, fail, options) => {
      const geolocation = navigator.geolocation as Geolocation | undefined;
      if (geolocation === undefined) {
        fail("unavailable");
        return;
      }
      try {
        geolocation.getCurrentPosition(
          ({ coords }) =>
            succeed({ lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy }),
          (error) => fail(POSITION_ERRORS[error.code] ?? "unavailable"),
          options,
        );
      } catch {
        fail("unavailable");
      }
    },
  };
}
