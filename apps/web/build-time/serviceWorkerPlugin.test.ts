import type { ResolvedConfig } from "vite";
import { describe, expect, it } from "vitest";
import { serviceWorkerPlugin } from "./serviceWorkerPlugin.ts";

type Hook = (this: unknown, ...args: unknown[]) => unknown;

describe("serviceWorkerPlugin", () => {
  it("ne fait rien après un build en échec, pour laisser voir l'erreur d'origine", async () => {
    const plugin = serviceWorkerPlugin();
    const config = { root: "/introuvable", build: { outDir: "dist" }, publicDir: "" };
    (plugin.configResolved as Hook).call({}, config as unknown as ResolvedConfig);
    (plugin.buildEnd as Hook).call({}, new Error("erreur de compilation"));
    await expect((plugin.closeBundle as Hook).call({})).resolves.toBeUndefined();
  });
});
