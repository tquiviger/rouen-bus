import { describe, expect, it } from "vitest";
import { createNavigator, type NavigatorEnv } from "./navigator.ts";

/** Historique en mémoire. Avec `deferred`, les transitions attendent `flush()`, comme une View Transition. */
function memoryEnv(initialPath: string, { deferred = false } = {}) {
  const entries = [initialPath];
  let index = 0;
  const popListeners = new Set<() => void>();
  const pending: (() => void)[] = [];
  const log: string[] = [];
  const env: NavigatorEnv = {
    pathname: () => entries[index] ?? "/",
    push(path) {
      entries.splice(index + 1, Infinity, path);
      index += 1;
    },
    onPopState(listener) {
      popListeners.add(listener);
    },
    scrollToTop() {
      log.push("scroll");
    },
    transition(update) {
      log.push("transition");
      if (deferred) pending.push(update);
      else update();
    },
  };
  return {
    env,
    entries,
    log,
    flush() {
      for (const update of pending.splice(0)) update();
    },
    back() {
      index -= 1;
      for (const listener of popListeners) listener();
    },
  };
}

describe("createNavigator", () => {
  it("lit l'écran de l'URL de départ", () => {
    const { env } = memoryEnv("/ligne/tcar-91");
    expect(createNavigator(env).getRoute()).toEqual({ name: "line", lineId: "tcar-91" });
  });

  it("ajoute une entrée d'historique et prévient les abonnés quand on navigue", () => {
    const browser = memoryEnv("/");
    const navigator = createNavigator(browser.env);
    const seen: unknown[] = [];
    navigator.subscribe(() => seen.push(navigator.getRoute()));

    navigator.navigate({ name: "stop", stopAreaId: "tcar-st-tarts" });

    expect(browser.entries).toEqual(["/", "/arret/tcar-st-tarts"]);
    expect(seen).toEqual([{ name: "stop", stopAreaId: "tcar-st-tarts" }]);
  });

  it("n'empile pas l'écran déjà affiché", () => {
    const browser = memoryEnv("/recherche");
    const navigator = createNavigator(browser.env);

    navigator.navigate({ name: "search" });

    expect(browser.entries).toEqual(["/recherche"]);
  });

  it("reconnaît l'écran déjà affiché sous une autre écriture de son URL", () => {
    const browser = memoryEnv("/recherche/");
    const navigator = createNavigator(browser.env);

    navigator.navigate({ name: "search" });

    expect(browser.entries).toEqual(["/recherche/"]);
  });

  it("n'empile qu'une entrée sur un double clic pendant la transition", () => {
    const browser = memoryEnv("/", { deferred: true });
    const navigator = createNavigator(browser.env);

    navigator.navigate({ name: "line", lineId: "tcar-91" });
    navigator.navigate({ name: "line", lineId: "tcar-91" });
    browser.flush();

    expect(browser.entries).toEqual(["/", "/ligne/tcar-91"]);
  });

  it("suit le bouton retour du navigateur, même sans abonné", () => {
    const browser = memoryEnv("/");
    const navigator = createNavigator(browser.env);
    navigator.navigate({ name: "line", lineId: "tcar-91" });

    browser.back();

    expect(navigator.getRoute()).toEqual({ name: "home" });
  });

  it("prévient les abonnés au retour arrière", () => {
    const browser = memoryEnv("/");
    const navigator = createNavigator(browser.env);
    let notified = 0;
    navigator.subscribe(() => {
      notified += 1;
    });
    navigator.navigate({ name: "line", lineId: "tcar-91" });

    browser.back();

    expect(notified).toBe(2);
  });

  it("remonte en haut de page dans la transition d'une navigation, pas au retour arrière", () => {
    const browser = memoryEnv("/", { deferred: true });
    const navigator = createNavigator(browser.env);

    navigator.navigate({ name: "search" });
    expect(browser.log).toEqual(["transition"]);
    browser.flush();
    browser.back();
    browser.flush();

    expect(browser.log).toEqual(["transition", "scroll", "transition"]);
  });

  it("renvoie le même objet tant que l'URL ne change pas", () => {
    const browser = memoryEnv("/ligne/tcar-91");
    const navigator = createNavigator(browser.env);
    const before = navigator.getRoute();

    navigator.navigate({ name: "line", lineId: "tcar-91" });

    expect(navigator.getRoute()).toBe(before);
  });

  it("distingue l'arrivée, une navigation et un retour dans l'historique", () => {
    const browser = memoryEnv("/");
    const navigator = createNavigator(browser.env);
    expect(navigator.getArrival()).toBe("load");

    navigator.navigate({ name: "search" });
    expect(navigator.getArrival()).toBe("push");

    navigator.navigate({ name: "line", lineId: "tcar-91" });
    browser.back();
    expect(navigator.getArrival()).toBe("history");
  });
});
