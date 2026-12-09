import { describe, expect, it } from "vitest";
import { isRouterClick } from "./Router.tsx";

const click = {
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
};

describe("isRouterClick", () => {
  it("intercepte un clic gauche simple", () => {
    expect(isRouterClick(click, {})).toBe(true);
  });

  it("intercepte un lien qui vise explicitement l'onglet courant", () => {
    expect(isRouterClick(click, { target: "_self" })).toBe(true);
  });

  it.each([
    ["clic du milieu", { button: 1 }],
    ["Cmd + clic", { metaKey: true }],
    ["Ctrl + clic", { ctrlKey: true }],
    ["Maj + clic", { shiftKey: true }],
    ["Alt + clic", { altKey: true }],
    ["clic déjà traité", { defaultPrevented: true }],
  ])("laisse le navigateur gérer un %s", (_, override) => {
    expect(isRouterClick({ ...click, ...override }, {})).toBe(false);
  });

  it.each([
    ["un lien vers un autre onglet", { target: "_blank" }],
    ["un téléchargement", { download: true }],
    ["un téléchargement nommé", { download: "horaires.json" }],
  ])("laisse le navigateur gérer %s", (_, link) => {
    expect(isRouterClick(click, link)).toBe(false);
  });
});
