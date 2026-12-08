// Régénère data/communes.geojson à partir de geo.api.gouv.fr et du GTFS local (pnpm data:fetch).
// À relancer quand une zone d'arrêt tombe hors des contours versionnés.
import { writeFile } from "node:fs/promises";
import { type CommuneBoundaries, createCommuneLocator } from "../communes.ts";
import { COMMUNES_FILE, GTFS_DIR } from "../paths.ts";
import { readTable } from "../read-table.ts";

const GEO_API = "https://geo.api.gouv.fr";
const METROPOLE_SIREN = "200023414";
/** Environ 11 m en latitude : assez fin pour situer un arrêt, assez grossier pour un fichier léger. */
const TOLERANCE_DEGREES = 0.0001;
/** Environ 1 m. */
const DECIMALS = 5;

type Position = [number, number];
type Feature = CommuneBoundaries["features"][number];
interface ApiFeature {
  properties: { nom: string; code: string };
  geometry: Feature["geometry"];
}

async function getJson<T>(path: string, attempt = 1): Promise<T> {
  const response = await fetch(`${GEO_API}${path}`);
  // L'API limite le débit (429) et renvoie parfois des 5xx passagers.
  if ((response.status === 429 || response.status >= 500) && attempt < 4) {
    await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    return getJson(path, attempt + 1);
  }
  if (!response.ok) throw new Error(`${path} : HTTP ${response.status}`);
  return (await response.json()) as T;
}

function distanceToSegment([x, y]: Position, [x1, y1]: Position, [x2, y2]: Position): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / length));
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
}

/** Douglas-Peucker sur un anneau fermé : garde le premier et le dernier point. */
function simplify(points: Position[]): Position[] {
  if (points.length <= 4) return points;
  const last = points.length - 1;
  const [origin] = points as [Position];
  // Le premier et le dernier point d'un anneau sont confondus : on coupe d'abord au point le plus éloigné.
  let farthest = 1;
  for (let i = 2; i < last; i++) {
    const [x, y] = points[i] as Position;
    const [fx, fy] = points[farthest] as Position;
    if (Math.hypot(x - origin[0], y - origin[1]) > Math.hypot(fx - origin[0], fy - origin[1])) {
      farthest = i;
    }
  }
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = keep[farthest] = keep[last] = true;
  const stack: [number, number][] = [
    [0, farthest],
    [farthest, last],
  ];
  while (stack.length > 0) {
    const [start, end] = stack.pop() as [number, number];
    let index = -1;
    let max = TOLERANCE_DEGREES;
    for (let i = start + 1; i < end; i++) {
      const d = distanceToSegment(
        points[i] as Position,
        points[start] as Position,
        points[end] as Position,
      );
      if (d > max) [index, max] = [i, d];
    }
    if (index !== -1) {
      keep[index] = true;
      stack.push([start, index], [index, end]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function round(value: number): number {
  return Number(value.toFixed(DECIMALS));
}

function compact({ properties, geometry }: ApiFeature): Feature {
  const rings = (polygon: Position[][]) =>
    polygon.map((ring) => simplify(ring).map(([lon, lat]): Position => [round(lon), round(lat)]));
  return {
    type: "Feature",
    properties: { code: properties.code, name: properties.nom },
    geometry:
      geometry.type === "Polygon"
        ? { type: "Polygon", coordinates: rings(geometry.coordinates) }
        : { type: "MultiPolygon", coordinates: geometry.coordinates.map(rings) },
  };
}

const metropole = await getJson<{ features: ApiFeature[] }>(
  `/epcis/${METROPOLE_SIREN}/communes?format=geojson&geometry=contour&fields=nom,code`,
);
const features = metropole.features.map(compact);

const outside = new Set<string>();
// Sans tolérance : un arrêt juste hors de la Métropole doit faire venir sa vraie commune.
const locate = () =>
  createCommuneLocator({ type: "FeatureCollection", features }, { maxGapMeters: 0 });
let communeAt = locate();
for await (const stop of readTable(GTFS_DIR, "stops")) {
  if (stop.locationType > 1 || communeAt(stop.lat, stop.lon)) continue;
  const [commune] = await getJson<{ code: string }[]>(
    `/communes?lat=${stop.lat}&lon=${stop.lon}&fields=code&format=json`,
  );
  if (!commune || features.some((f) => f.properties.code === commune.code)) continue;
  outside.add(commune.code);
  // Ajoutée tout de suite : les arrêts suivants de cette commune n'appellent plus l'API.
  features.push(
    compact(
      await getJson<ApiFeature>(
        `/communes/${commune.code}?format=geojson&geometry=contour&fields=nom,code`,
      ),
    ),
  );
  communeAt = locate();
}

features.sort((a, b) => (a.properties.code < b.properties.code ? -1 : 1));
// Une commune par ligne : des diffs lisibles sans gonfler le fichier.
const body = features.map((feature) => JSON.stringify(feature)).join(",\n");
await writeFile(COMMUNES_FILE, `{"type":"FeatureCollection","features":[\n${body}\n]}\n`);

console.log(
  `${features.length} communes écrites dans ${COMMUNES_FILE}` +
    ` (dont ${outside.size} hors de la Métropole)`,
);

// Même règle qu'au build, interstices compris : ces arrêts auront une commune null.
const buildCommuneAt = createCommuneLocator({ type: "FeatureCollection", features });
const homeless: string[] = [];
for await (const stop of readTable(GTFS_DIR, "stops")) {
  if (stop.locationType <= 1 && !buildCommuneAt(stop.lat, stop.lon)) {
    homeless.push(`${stop.stopId} « ${stop.name} » (${stop.lat}, ${stop.lon})`);
  }
}
console.log(
  homeless.length === 0
    ? "Tous les arrêts tombent dans une commune."
    : `${homeless.length} arrêts hors de tout contour :\n${homeless.join("\n")}`,
);
