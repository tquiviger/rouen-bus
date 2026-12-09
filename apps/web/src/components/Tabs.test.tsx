import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { nextTabIndex, Tabs } from "./Tabs.tsx";

describe("nextTabIndex", () => {
  it.each([
    ["ArrowRight", 0, 1],
    ["ArrowRight", 2, 0],
    ["ArrowLeft", 0, 2],
    ["ArrowLeft", 2, 1],
    ["Home", 2, 0],
    ["End", 0, 2],
  ])("%s depuis l'onglet %i mène à l'onglet %i sur trois", (key, current, expected) => {
    expect(nextTabIndex(key, current, 3)).toBe(expected);
  });

  it("ignore les autres touches", () => {
    expect(nextTabIndex("Enter", 1, 3)).toBeNull();
  });
});

describe("Tabs", () => {
  const html = renderToString(
    <Tabs
      label="Affichage des passages"
      selectedId="hour"
      onSelect={() => {}}
      tabs={[
        { id: "line", label: "Par ligne", panel: <p>Blocs par ligne</p> },
        { id: "hour", label: "Par heure", panel: <p>Passages triés</p> },
      ]}
    />,
  );
  const tag = (label: string) => html.match(new RegExp(`<button[^>]*>${label}</button>`))?.[0];

  it("expose une liste d'onglets nommée", () => {
    expect(html).toMatch(/role="tablist" aria-label="Affichage des passages"/);
  });

  it("ne rend focalisable que l'onglet sélectionné", () => {
    expect(tag("Par heure")).toMatch(/aria-selected="true"/);
    expect(tag("Par heure")).toMatch(/tabindex="0"/);
    expect(tag("Par ligne")).toMatch(/aria-selected="false"/);
    expect(tag("Par ligne")).toMatch(/tabindex="-1"/);
  });

  it("n'affiche que le panneau sélectionné, relié à son onglet", () => {
    const tabId = tag("Par heure")?.match(/ id="([^"]+)"/)?.[1];
    const panelId = tag("Par heure")?.match(/aria-controls="([^"]+)"/)?.[1];

    expect(html).toContain("Passages triés");
    expect(html).not.toContain("Blocs par ligne");
    expect(html).toContain(`role="tabpanel" id="${panelId}" aria-labelledby="${tabId}"`);
  });

  it("ne référence pas de panneau absent depuis un onglet non sélectionné", () => {
    expect(tag("Par ligne")).not.toContain("aria-controls");
  });
});
