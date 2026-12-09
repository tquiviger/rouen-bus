import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StopFavourite } from "./favouritesStore.ts";
import { StorageNotice } from "./StorageNotice.tsx";

const theatre: StopFavourite = {
  kind: "stop",
  stopAreaId: "tcar-st-tarts",
  stopName: "Théâtre des Arts",
};

describe("StorageNotice", () => {
  it("prévient que les favoris ne dureront que la visite quand le stockage est indisponible", () => {
    expect(
      renderToStaticMarkup(<StorageNotice state={{ favourites: [theatre], persisted: false }} />),
    ).toContain("Favoris gardés pendant cette visite seulement");
  });

  it("ne dit rien tant qu'aucun favori n'est en jeu ou quand ils sont conservés", () => {
    expect(
      renderToStaticMarkup(<StorageNotice state={{ favourites: [], persisted: false }} />),
    ).toBe("");
    expect(
      renderToStaticMarkup(<StorageNotice state={{ favourites: [theatre], persisted: true }} />),
    ).toBe("");
  });
});
