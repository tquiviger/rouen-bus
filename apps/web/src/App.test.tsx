import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "./App.tsx";

describe("App", () => {
  it("affiche le nom de l'app", () => {
    expect(renderToString(<App />)).toContain("rouen bus");
  });
});
