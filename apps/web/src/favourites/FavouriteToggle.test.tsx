import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FavouriteToggle } from "./FavouriteToggle.tsx";

describe("FavouriteToggle", () => {
  it("annonce un bouton bascule, nommé, non enfoncé tant que le favori n'existe pas", () => {
    const html = renderToStaticMarkup(
      <FavouriteToggle active={false} label="Métro vers Boulingrin" onToggle={() => {}} />,
    );

    expect(html).toMatch(/^<button type="button"[^>]*aria-pressed="false"/);
    expect(html).toContain('aria-label="Favori : Métro vers Boulingrin"');
    expect(html).toContain('title="Ajouter aux favoris"');
  });

  it("passe à l'état enfoncé une fois le favori ajouté", () => {
    const html = renderToStaticMarkup(
      <FavouriteToggle active label="Théâtre des Arts" onToggle={() => {}} />,
    );

    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('title="Retirer des favoris"');
  });
});
