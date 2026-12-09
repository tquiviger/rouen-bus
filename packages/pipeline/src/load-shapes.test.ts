import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadShapes } from "./load-shapes.ts";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "shapes-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("loadShapes", () => {
  it("regroupe les points par shape, dans l'ordre des rangs et non du fichier", async () => {
    await writeFile(
      join(dir, "shapes.txt"),
      "shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence,shape_dist_traveled\n" +
        "S1,49.2,1.2,20,\n" +
        "S2,49.5,1.5,1,\n" +
        "S1,49.1,1.1,3,\n",
    );

    const shapes = await loadShapes(dir);

    expect(Object.fromEntries(shapes)).toEqual({
      S1: [
        [1.1, 49.1],
        [1.2, 49.2],
      ],
      S2: [[1.5, 49.5]],
    });
  });

  it("renvoie un index vide sans shapes.txt", async () => {
    expect((await loadShapes(dir)).size).toBe(0);
  });
});
