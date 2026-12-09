import type { LonLat, ShapePoint } from "@rouen-bus/core";
import { readTable } from "./read-table.ts";

/** Points de chaque shape par rang croissant, indexés par shape_id. Vide sans shapes.txt. */
export async function loadShapes(gtfsDir: string): Promise<Map<string, LonLat[]>> {
  const pointsByShape = new Map<string, ShapePoint[]>();
  for await (const point of readTable(gtfsDir, "shapes")) {
    const points = pointsByShape.get(point.shapeId) ?? [];
    pointsByShape.set(point.shapeId, points);
    points.push(point);
  }
  return new Map(
    [...pointsByShape].map(([shapeId, points]) => [
      shapeId,
      points.sort((a, b) => a.sequence - b.sequence).map(({ lon, lat }) => [lon, lat] as const),
    ]),
  );
}
