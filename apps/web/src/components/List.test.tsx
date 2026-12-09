import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { List, ListItem } from "./List.tsx";

describe("List", () => {
  it("nomme la liste par son titre de section", () => {
    const html = renderToString(
      <List title="Favoris">
        <ListItem>Théâtre des Arts</ListItem>
      </List>,
    );
    const titleId = html.match(/<h2[^>]* id="([^"]+)"/)?.[1];

    expect(html).toMatch(/<h2[^>]*>Favoris<\/h2>/);
    expect(html).toContain(`<ul aria-labelledby="${titleId}"`);
    expect(html).toMatch(/<li[^>]*>Théâtre des Arts<\/li>/);
  });

  it("se rend sans titre", () => {
    const html = renderToString(
      <List>
        <ListItem>Théâtre des Arts</ListItem>
      </List>,
    );

    expect(html).not.toContain("<h2");
    expect(html).not.toContain("aria-labelledby");
  });
});
