import { describe, expect, it } from "vitest";
import { MAX_SHOWN_RESULTS, nextFocusIndex, resultCountMessage } from "./resultsNavigation.ts";

describe("annonce du nombre de résultats", () => {
  it.each([
    [0, "Aucun résultat."],
    [1, "1 résultat."],
    [12, "12 résultats."],
    [MAX_SHOWN_RESULTS, "30 résultats."],
    [143, "143 résultats, les 30 premiers sont affichés."],
  ])("%i résultat(s) : « %s »", (total, message) => {
    expect(resultCountMessage(total)).toBe(message);
  });
});

const key = (
  name: string,
  modifiers: Partial<Record<"altKey" | "ctrlKey" | "metaKey", boolean>> = {},
) => ({
  key: name,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  ...modifiers,
});

// "field" : le champ de saisie. 0 et plus : les résultats. null : un autre contrôle.
describe("navigation au clavier entre le champ et les résultats", () => {
  it("descend du champ vers le premier résultat, puis de résultat en résultat", () => {
    expect(nextFocusIndex(key("ArrowDown"), "field", 3)).toBe(0);
    expect(nextFocusIndex(key("ArrowDown"), 0, 3)).toBe(1);
  });

  it("reste sur le dernier résultat", () => {
    expect(nextFocusIndex(key("ArrowDown"), 2, 3)).toBe(2);
  });

  it("remonte jusqu'au champ, sans aller au-delà", () => {
    expect(nextFocusIndex(key("ArrowUp"), 1, 3)).toBe(0);
    expect(nextFocusIndex(key("ArrowUp"), 0, 3)).toBe("field");
    expect(nextFocusIndex(key("ArrowUp"), "field", 3)).toBe("field");
  });

  it("ne descend pas sans résultat", () => {
    expect(nextFocusIndex(key("ArrowDown"), "field", 0)).toBe("field");
  });

  it("laisse les autres touches au navigateur", () => {
    expect(nextFocusIndex(key("Tab"), 0, 3)).toBeNull();
    expect(nextFocusIndex(key("a"), "field", 3)).toBeNull();
  });

  it("laisse au navigateur les flèches avec Alt, Ctrl ou Cmd", () => {
    expect(nextFocusIndex(key("ArrowDown", { altKey: true }), "field", 3)).toBeNull();
    expect(nextFocusIndex(key("ArrowUp", { ctrlKey: true }), 1, 3)).toBeNull();
    expect(nextFocusIndex(key("ArrowDown", { metaKey: true }), 0, 3)).toBeNull();
  });

  it("ignore les flèches sur un autre contrôle que le champ ou un résultat", () => {
    expect(nextFocusIndex(key("ArrowDown"), null, 3)).toBeNull();
  });
});
