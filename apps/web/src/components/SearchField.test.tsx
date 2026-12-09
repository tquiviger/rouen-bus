import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SearchField } from "./SearchField.tsx";

const render = (value: string) =>
  renderToString(
    <SearchField label="Rechercher une ligne ou un arrêt" value={value} onChange={() => {}} />,
  );

describe("SearchField", () => {
  it("relie le champ de recherche à son libellé", () => {
    const html = render("");
    const inputId = html.match(/<input[^>]* id="([^"]+)"/)?.[1];

    expect(html).toMatch(/<input[^>]*type="search"/);
    expect(html).toContain(`for="${inputId}"`);
    expect(html).toContain("Rechercher une ligne ou un arrêt");
  });

  it("propose d'effacer la saisie seulement quand elle n'est pas vide", () => {
    expect(render("")).not.toContain("Effacer");
    expect(render("Théâtre")).toContain("Effacer la recherche");
  });
});
