import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "../design/contrast.ts";
import { LineBadge } from "./LineBadge.tsx";

describe("LineBadge", () => {
  it("annonce la ligne aux lecteurs d'écran", () => {
    const html = renderToString(<LineBadge shortName="T1" color="E63027" textColor="ffffff" />);

    expect(html).toMatch(/<span class="visually-hidden">Ligne <\/span>T1/);
  });

  it("affiche la ligne 33 avec un contraste d'au moins 4,5:1", () => {
    const html = renderToString(<LineBadge shortName="33" color="00A983" textColor="ffffff" />);
    const background = html.match(/background-color:(#[0-9A-F]{6})/)?.[1];
    const text = html.match(/[^-]color:(#[0-9A-F]{6})/)?.[1];

    expect(text).toBe("#FFFFFF");
    expect(background).toBeDefined();
    expect(contrastRatio(background ?? "", text ?? "")).toBeGreaterThanOrEqual(4.5);
  });
});
