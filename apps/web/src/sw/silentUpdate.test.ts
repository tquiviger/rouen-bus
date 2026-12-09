import { describe, expect, it, vi } from "vitest";
import { SKIP_WAITING } from "./messages.ts";
import {
  type RegistrationLike,
  type SilentUpdateEnv,
  startSilentUpdate,
  type WorkerLike,
} from "./silentUpdate.ts";

function fakeWorker(state: ServiceWorkerState = "installed") {
  const listeners: (() => void)[] = [];
  const worker = {
    state,
    postMessage: vi.fn(),
    addEventListener: (_type: "statechange", listener: () => void) => listeners.push(listener),
  };
  return {
    worker: worker as WorkerLike & { postMessage: ReturnType<typeof vi.fn> },
    becomes(next: ServiceWorkerState) {
      worker.state = next;
      for (const listener of listeners) listener();
    },
  };
}

/** Navigateur simulé : une page contrôlée par un service worker, visible au départ. */
function browser(options: { controlled?: boolean; waiting?: WorkerLike } = {}) {
  let hidden = false;
  let controlled = options.controlled ?? true;
  const visibilityListeners: (() => void)[] = [];
  const controllerListeners: (() => void)[] = [];
  const updateFoundListeners: (() => void)[] = [];
  const registration = {
    waiting: options.waiting ?? null,
    installing: null as WorkerLike | null,
    update: vi.fn(async () => {}),
    addEventListener: (_type: "updatefound", listener: () => void) =>
      updateFoundListeners.push(listener),
  } satisfies RegistrationLike;
  const reload = vi.fn();
  let time = 0;
  let timers: { at: number; run: () => void }[] = [];
  let networkDataDate: string | null = "2026-12-08T05:00:00.000Z";
  const env: SilentUpdateEnv = {
    registration,
    controlled: () => controlled,
    onControllerChange: (listener) => controllerListeners.push(listener),
    hidden: () => hidden,
    onVisibilityChange: (listener) => visibilityListeners.push(listener),
    reload,
    builtDataDate: "2026-12-08T05:00:00.000Z",
    networkDataDate: async () => networkDataDate,
    now: () => time,
    later: (run, ms) => {
      timers.push({ at: time + ms, run });
    },
  };
  return {
    env,
    /** Avance l'horloge simulée et lance les minuteries échues. */
    advance(ms: number) {
      time += ms;
      const due = timers.filter((timer) => timer.at <= time);
      timers = timers.filter((timer) => timer.at > time);
      for (const timer of due) timer.run();
    },
    registration,
    reload,
    setNetworkDataDate(version: string | null) {
      networkDataDate = version;
    },
    hide() {
      hidden = true;
      for (const listener of visibilityListeners) listener();
    },
    show() {
      hidden = false;
      for (const listener of visibilityListeners) listener();
    },
    /** Un nouveau service worker prend le contrôle de la page (après skipWaiting). */
    takeControl() {
      controlled = true;
      for (const listener of controllerListeners) listener();
    },
    /** Le navigateur trouve une nouvelle version et commence à l'installer. */
    findUpdate() {
      const installing = fakeWorker("installing");
      registration.installing = installing.worker;
      for (const listener of updateFoundListeners) listener();
      return {
        ...installing,
        installed() {
          registration.installing = null;
          registration.waiting = installing.worker;
          installing.becomes("installed");
        },
      };
    },
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("startSilentUpdate", () => {
  it("n'active pas une nouvelle version tant que la page est visible", () => {
    const { worker } = fakeWorker();
    const b = browser({ waiting: worker });
    startSilentUpdate(b.env);
    expect(worker.postMessage).not.toHaveBeenCalled();
    expect(b.reload).not.toHaveBeenCalled();
  });

  it("active la version en attente quand la page passe en arrière-plan, puis recharge", () => {
    const { worker } = fakeWorker();
    const b = browser({ waiting: worker });
    startSilentUpdate(b.env);
    b.hide();
    expect(worker.postMessage).toHaveBeenCalledWith(SKIP_WAITING);
    expect(b.reload).not.toHaveBeenCalled();
    b.takeControl();
    expect(b.reload).toHaveBeenCalledOnce();
  });

  it("active une version installée pendant que la page est déjà cachée", () => {
    const b = browser();
    startSilentUpdate(b.env);
    b.hide();
    const update = b.findUpdate();
    expect(update.worker.postMessage).not.toHaveBeenCalled();
    update.installed();
    expect(update.worker.postMessage).toHaveBeenCalledWith(SKIP_WAITING);
  });

  it("attend l'arrière-plan pour une version installée pendant que la page est visible", () => {
    const b = browser();
    startSilentUpdate(b.env);
    const update = b.findUpdate();
    update.installed();
    expect(update.worker.postMessage).not.toHaveBeenCalled();
    b.hide();
    expect(update.worker.postMessage).toHaveBeenCalledWith(SKIP_WAITING);
  });

  it("suit une installation déjà en cours au démarrage", () => {
    const installing = fakeWorker("installing");
    const b = browser();
    b.registration.installing = installing.worker;
    startSilentUpdate(b.env);
    b.hide();
    b.registration.waiting = installing.worker;
    installing.becomes("installed");
    expect(installing.worker.postMessage).toHaveBeenCalledWith(SKIP_WAITING);
  });

  it("reporte le rechargement à l'arrière-plan si un autre onglet a activé la version", () => {
    const b = browser();
    startSilentUpdate(b.env);
    b.takeControl();
    expect(b.reload).not.toHaveBeenCalled();
    b.show();
    expect(b.reload).not.toHaveBeenCalled();
    b.hide();
    expect(b.reload).toHaveBeenCalledOnce();
  });

  it("ne recharge pas à la première installation, quand le service worker prend la main", () => {
    const b = browser({ controlled: false });
    startSilentUpdate(b.env);
    b.hide();
    b.takeControl();
    b.show();
    b.hide();
    expect(b.reload).not.toHaveBeenCalled();
  });

  it("cherche une nouvelle version quand les données du réseau ne sont plus celles du build", async () => {
    const b = browser();
    b.setNetworkDataDate("2026-12-09T05:00:00.000Z");
    startSilentUpdate(b.env);
    await flush();
    expect(b.registration.update).toHaveBeenCalledOnce();
  });

  it("ne cherche rien quand les données du réseau sont celles du build", async () => {
    const b = browser();
    startSilentUpdate(b.env);
    await flush();
    expect(b.registration.update).not.toHaveBeenCalled();
  });

  it("revérifie la version des données quand la page redevient visible", async () => {
    const b = browser();
    startSilentUpdate(b.env);
    await flush();
    b.setNetworkDataDate("2026-12-09T05:00:00.000Z");
    b.hide();
    await flush();
    expect(b.registration.update).not.toHaveBeenCalled();
    b.advance(5 * 60_000);
    b.show();
    await flush();
    expect(b.registration.update).toHaveBeenCalledOnce();
  });

  it("ne conclut rien sans version lisible, hors ligne ou sans données au build", async () => {
    const offline = browser();
    offline.setNetworkDataDate(null);
    startSilentUpdate(offline.env);
    const withoutData = browser();
    startSilentUpdate({ ...withoutData.env, builtDataDate: null });
    await flush();
    expect(offline.registration.update).not.toHaveBeenCalled();
    expect(withoutData.registration.update).not.toHaveBeenCalled();
  });

  it("ignore l'échec de la lecture des données et de la recherche de version", async () => {
    const unhandled: unknown[] = [];
    const record = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", record);
    try {
      const unreadable = browser();
      startSilentUpdate({
        ...unreadable.env,
        networkDataDate: () => Promise.reject(new Error("réseau")),
      });
      const failing = browser();
      failing.setNetworkDataDate("2026-12-09T05:00:00.000Z");
      // Pas de mockRejectedValue : vi.fn marquerait la promesse rendue comme traitée.
      startSilentUpdate({
        ...failing.env,
        registration: { ...failing.registration, update: () => Promise.reject(new Error("404")) },
      });
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", record);
    }
  });

  it("recharge la page cachée si la version activée ne prend pas le contrôle", () => {
    const { worker } = fakeWorker();
    const b = browser({ waiting: worker });
    startSilentUpdate(b.env);
    b.hide();
    b.advance(2_999);
    expect(b.reload).not.toHaveBeenCalled();
    b.advance(1);
    expect(b.reload).toHaveBeenCalledOnce();
  });

  it("ne recharge pas après le délai si la page est redevenue visible", () => {
    const { worker } = fakeWorker();
    const b = browser({ waiting: worker });
    startSilentUpdate(b.env);
    b.hide();
    b.show();
    b.advance(3_000);
    expect(b.reload).not.toHaveBeenCalled();
  });

  it("ne recharge qu'une fois quand la prise de contrôle précède le délai", () => {
    const { worker } = fakeWorker();
    const b = browser({ waiting: worker });
    startSilentUpdate(b.env);
    b.hide();
    b.takeControl();
    b.advance(3_000);
    expect(b.reload).toHaveBeenCalledOnce();
  });

  it("vérifie la date des données au plus une fois toutes les 5 minutes", async () => {
    const b = browser();
    b.setNetworkDataDate("2026-12-09T05:00:00.000Z");
    startSilentUpdate(b.env);
    await flush();
    b.advance(60_000);
    b.hide();
    b.show();
    await flush();
    expect(b.registration.update).toHaveBeenCalledOnce();
    b.advance(4 * 60_000);
    b.hide();
    b.show();
    await flush();
    expect(b.registration.update).toHaveBeenCalledTimes(2);
  });

  describe("reloadNow (module introuvable)", () => {
    it("active la version en attente et recharge dès qu'elle contrôle la page, même visible", () => {
      const { worker } = fakeWorker();
      const b = browser({ waiting: worker });
      const updater = startSilentUpdate(b.env);
      updater.reloadNow();
      expect(worker.postMessage).toHaveBeenCalledWith(SKIP_WAITING);
      expect(b.reload).not.toHaveBeenCalled();
      b.takeControl();
      expect(b.reload).toHaveBeenCalledOnce();
    });

    it("recharge après le délai si la version activée ne prend pas le contrôle", () => {
      const { worker } = fakeWorker();
      const b = browser({ waiting: worker });
      startSilentUpdate(b.env).reloadNow();
      b.advance(3_000);
      expect(b.reload).toHaveBeenCalledOnce();
    });

    it("cherche d'abord une nouvelle version : l'ancien shell resservirait le module manquant", async () => {
      const b = browser();
      b.registration.update.mockImplementation(async () => {
        b.findUpdate().installed();
      });
      startSilentUpdate(b.env).reloadNow();
      expect(b.reload).not.toHaveBeenCalled();
      await flush();
      expect(b.registration.waiting?.postMessage).toHaveBeenCalledWith(SKIP_WAITING);
      expect(b.reload).not.toHaveBeenCalled();
      b.takeControl();
      expect(b.reload).toHaveBeenCalledOnce();
    });

    it("attend la fin d'une installation en cours", () => {
      const b = browser();
      const updater = startSilentUpdate(b.env);
      const update = b.findUpdate();
      updater.reloadNow();
      expect(b.registration.update).not.toHaveBeenCalled();
      update.installed();
      expect(update.worker.postMessage).toHaveBeenCalledWith(SKIP_WAITING);
    });

    it("recharge si l'installation en cours échoue", () => {
      const b = browser();
      const updater = startSilentUpdate(b.env);
      const update = b.findUpdate();
      updater.reloadNow();
      update.becomes("redundant");
      expect(b.reload).toHaveBeenCalledOnce();
    });

    it("recharge quand aucune nouvelle version n'existe", async () => {
      const b = browser();
      startSilentUpdate(b.env).reloadNow();
      await flush();
      expect(b.registration.update).toHaveBeenCalledOnce();
      expect(b.reload).toHaveBeenCalledOnce();
    });

    it("recharge quand la recherche de version échoue", async () => {
      const b = browser();
      b.registration.update.mockImplementation(async () => {
        throw new Error("hors ligne");
      });
      startSilentUpdate(b.env).reloadNow();
      await flush();
      expect(b.reload).toHaveBeenCalledOnce();
    });

    it("recharge tout de suite sans service worker aux commandes", () => {
      const b = browser({ controlled: false });
      startSilentUpdate(b.env).reloadNow();
      expect(b.reload).toHaveBeenCalledOnce();
    });
  });
});
