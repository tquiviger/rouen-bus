import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SkipLink, skipTo } from "./SkipLink.tsx";

describe("SkipLink", () => {
  it("garde une ancre native vers sa cible, utilisable sans JavaScript", () => {
    expect(renderToStaticMarkup(<SkipLink targetId="contenu">Aller au contenu</SkipLink>)).toMatch(
      /^<a href="#contenu"[^>]*>Aller au contenu<\/a>$/,
    );
  });

  it("place le focus sur la cible sans ajouter d'entrée à l'historique", () => {
    const calls: string[] = [];
    const target = { focus: () => calls.push("focus") };
    const event = { preventDefault: () => calls.push("preventDefault") };

    skipTo(event, (id) => (id === "contenu" ? target : null), "contenu");

    expect(calls).toEqual(["preventDefault", "focus"]);
  });

  it("laisse le navigateur suivre l'ancre si la cible est absente", () => {
    const calls: string[] = [];
    skipTo({ preventDefault: () => calls.push("preventDefault") }, () => null, "contenu");
    expect(calls).toEqual([]);
  });
});
