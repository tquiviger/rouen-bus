import { describe, expect, it } from "vitest";
import {
  ACTIVE_POINTER_CACHE,
  ACTIVE_POINTER_URL,
  activeOfflineCopy,
  matchOfflineCopy,
  offlineCopyCacheName,
} from "./copyCaches.ts";
import { fakeCaches } from "./fakeCaches.ts";

const OLD = offlineCopyCacheName("2026-12-07T04:00:00.000Z");
const NEW = offlineCopyCacheName("2026-12-08T04:00:00.000Z");
const pointTo = (name: string) => ({ [ACTIVE_POINTER_CACHE]: { [ACTIVE_POINTER_URL]: name } });

describe("activeOfflineCopy", () => {
  it("suit le pointeur, pas l'ancienneté des caches", async () => {
    const { caches } = fakeCaches({ [OLD]: {}, [NEW]: {}, ...pointTo(NEW) });
    expect(await activeOfflineCopy(caches)).toBe(NEW);
  });

  it("ne sert pas une copie laissée incomplète, sans pointeur", async () => {
    const { caches } = fakeCaches({ [NEW]: { "/data/meta.json": "" } });
    expect(await activeOfflineCopy(caches)).toBeUndefined();
  });

  it("ignore un pointeur vers une copie supprimée", async () => {
    const { caches } = fakeCaches(pointTo(OLD));
    expect(await activeOfflineCopy(caches)).toBeUndefined();
  });
});

describe("matchOfflineCopy", () => {
  it("lit le fichier dans la copie active seulement", async () => {
    const { caches } = fakeCaches({
      [OLD]: { "/data/meta.json": "ancienne" },
      [NEW]: { "/data/meta.json": "nouvelle", "/data/departures/a.json": "partielle" },
      ...pointTo(OLD),
    });
    const meta = await matchOfflineCopy(caches, new Request("https://x.example/data/meta.json"));
    expect(await meta?.text()).toBe("ancienne");
    expect(
      await matchOfflineCopy(caches, new Request("https://x.example/data/departures/a.json")),
    ).toBeUndefined();
  });

  it("sans copie, ne trouve rien et ne crée aucun cache", async () => {
    const { caches, contents } = fakeCaches();
    expect(
      await matchOfflineCopy(caches, new Request("https://x.example/data/meta.json")),
    ).toBeUndefined();
    expect(contents()).toEqual({});
  });
});
