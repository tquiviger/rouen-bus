import { describe, expect, it } from "vitest";
import { createFeedReader } from "./feed-reader.ts";

// Les comportements communs (délai, cache, échec, lectures partagées) sont couverts par les
// tests de createRealtimeReader. Ici : ce qui varie d'un type de flux à l'autre.

const feedUrls = {
  A: "https://example.test/a-feed",
  B: "https://example.test/b-feed-autre-orthographe",
} as const;

function textFetch(calls: string[] = []): typeof fetch {
  return async (input) => {
    const url = input instanceof Request ? input.url : String(input);
    calls.push(url);
    return new Response(url.endsWith("a-feed") ? "alpha" : "beta");
  };
}

function decodeText(bytes: Uint8Array): { readonly text: string } {
  return { text: new TextDecoder().decode(bytes) };
}

describe("createFeedReader", () => {
  it("lit l'URL propre à chaque exploitant et décode le corps avec le décodeur fourni", async () => {
    const calls: string[] = [];
    const reader = createFeedReader({ feedUrls, decode: decodeText }, { fetch: textFetch(calls) });

    const results = await reader.read();

    expect(results).toEqual([
      { operator: "A", ok: true, text: "alpha" },
      { operator: "B", ok: true, text: "beta" },
    ]);
    expect(calls).toEqual([feedUrls.A, feedUrls.B]);
  });

  it("ne connaît que les exploitants dont il a l'URL", async () => {
    const calls: string[] = [];
    const reader = createFeedReader({ feedUrls, decode: decodeText }, { fetch: textFetch(calls) });

    const results = await reader.read(["B"]);

    expect(results.map((result) => result.operator)).toEqual(["B"]);
    expect(calls).toEqual([feedUrls.B]);
  });

  it("garde l'exploitant et le succès même si le décodé porte des champs du même nom", async () => {
    const reader = createFeedReader(
      { feedUrls, decode: () => ({ operator: "Z", ok: false, text: "x" }) },
      { fetch: textFetch() },
    );

    const [a] = await reader.read(["A"]);

    expect(a).toEqual({ operator: "A", ok: true, text: "x" });
  });

  it("donne un résultat en échec quand le décodeur lève une erreur", async () => {
    const reader = createFeedReader(
      {
        feedUrls,
        decode: () => {
          throw new Error("flux illisible");
        },
      },
      { fetch: textFetch() },
    );

    const [a] = await reader.read(["A"]);

    expect(a).toEqual({ operator: "A", ok: false, error: "flux illisible" });
  });

  it("garde un cache distinct par lecteur", async () => {
    const calls: string[] = [];
    const first = createFeedReader({ feedUrls, decode: decodeText }, { fetch: textFetch(calls) });
    const second = createFeedReader({ feedUrls, decode: decodeText }, { fetch: textFetch(calls) });

    await first.read(["A"]);
    await second.read(["A"]);

    expect(calls).toHaveLength(2);
  });
});
