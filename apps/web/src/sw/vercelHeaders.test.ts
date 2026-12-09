import { describe, expect, it } from "vitest";
import vercel from "../../../../vercel.json" with { type: "json" };
import { SERVICE_WORKER_URL } from "./register.ts";

describe("en-têtes de vercel.json", () => {
  it("fait revalider /sw.js à chaque visite, pour qu'un déploiement soit vu", () => {
    const rule = vercel.headers.find((header) => header.source === SERVICE_WORKER_URL);
    expect(rule?.headers).toContainEqual({ key: "Cache-Control", value: "no-cache" });
  });
});
