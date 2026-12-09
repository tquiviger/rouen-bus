import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast.ts";
import tokens from "./tokens.css?raw";

/** Couleurs qui ne portent jamais de texte : fond, filets, survol, bord des pastilles. */
const NON_TEXT_TOKENS = ["color-bg", "color-rule", "color-hover", "color-badge-edge"];

/** Toutes les couleurs `--nom: light-dark(clair, sombre)` de la feuille des tokens. */
const colorTokens = [...tokens.matchAll(/--(color-[\w-]+):\s*light-dark\(([^,]+),\s*([^)]+\)?)\)/g)]
  .map(([, name, light, dark]) => ({ name: name ?? "", light: light ?? "", dark: dark ?? "" }))
  .filter(({ name }) => name !== "");

function themeColor(name: string, theme: "light" | "dark"): string {
  const token = colorTokens.find((t) => t.name === name);
  if (!token) throw new Error(`Token --${name} introuvable`);
  return token[theme].trim();
}

const textTokens = colorTokens
  .map(({ name }) => name)
  .filter((name) => !NON_TEXT_TOKENS.includes(name));

describe("tokens de couleur", () => {
  it("trouve les couleurs de texte de la direction A2", () => {
    expect(textTokens).toEqual(
      expect.arrayContaining([
        "color-text",
        "color-text-secondary",
        "color-scheduled",
        "color-realtime",
        "color-delay",
      ]),
    );
  });
});

describe.each(["light", "dark"] as const)("tokens du thème %s", (theme) => {
  it.each(textTokens)("--%s atteint 4,5:1 sur le fond", (name) => {
    expect(
      contrastRatio(themeColor(name, theme), themeColor("color-bg", theme)),
    ).toBeGreaterThanOrEqual(4.5);
  });
});
