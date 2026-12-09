import type { LonLat } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { simplifyPolyline } from "./simplify-polyline.ts";

/** Un mètre vers l'est et vers le nord autour de Rouen, en degrés. */
const EAST = 1 / (111_320 * Math.cos((49.44 * Math.PI) / 180));
const NORTH = 1 / 110_574;

/** Point à x mètres à l'est et y mètres au nord du Théâtre des Arts. */
function at(x: number, y: number): LonLat {
  return [1.09 + x * EAST, 49.44 + y * NORTH];
}

function toMeters([lon, lat]: LonLat): [number, number] {
  return [(lon - 1.09) / EAST, (lat - 49.44) / NORTH];
}

/** Distance en mètres d'un point à la polyligne. */
function distanceTo(point: LonLat, polyline: readonly LonLat[]): number {
  const [px, py] = toMeters(point);
  return Math.min(
    ...polyline.slice(1).map((end, i) => {
      const [ax, ay] = toMeters(polyline[i] as LonLat);
      const [bx, by] = toMeters(end);
      const dx = bx - ax;
      const dy = by - ay;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(px - ax - t * dx, py - ay - t * dy);
    }),
  );
}

describe("simplifyPolyline", () => {
  it("retire un point à moins de la tolérance du segment qui l'encadre", () => {
    expect(simplifyPolyline([at(0, 0), at(50, 1.5), at(100, 0)], 2)).toEqual([
      at(0, 0),
      at(100, 0),
    ]);
  });

  it("garde un point au-delà de la tolérance", () => {
    expect(simplifyPolyline([at(0, 0), at(50, 3), at(100, 0)], 2)).toEqual([
      at(0, 0),
      at(50, 3),
      at(100, 0),
    ]);
  });

  it("garde toujours les extrémités, même d'une polyligne de deux points", () => {
    expect(simplifyPolyline([at(0, 0), at(1, 0)], 2)).toEqual([at(0, 0), at(1, 0)]);
    expect(simplifyPolyline([at(0, 0)], 2)).toEqual([at(0, 0)]);
    expect(simplifyPolyline([], 2)).toEqual([]);
  });

  it("garde le demi-tour d'un aller-retour dont les extrémités se confondent", () => {
    expect(simplifyPolyline([at(0, 0), at(100, 0), at(0, 0.5)], 2)).toEqual([
      at(0, 0),
      at(100, 0),
      at(0, 0.5),
    ]);
  });

  it("allège une courbe dense en restant à moins de la tolérance de chaque point", () => {
    const arc = Array.from({ length: 200 }, (_, i) => {
      const angle = (i / 199) * Math.PI;
      return at(300 * Math.cos(angle), 300 * Math.sin(angle));
    });

    const simplified = simplifyPolyline(arc, 2);

    expect(simplified.length).toBeLessThan(arc.length / 2);
    expect(simplified[0]).toEqual(arc[0]);
    expect(simplified.at(-1)).toEqual(arc.at(-1));
    for (const point of arc) expect(distanceTo(point, simplified)).toBeLessThan(2.01);
  });
});
