import type {
  Line,
  LineDetails,
  LineDirection,
  LineStopArea,
  LineTrip,
  LonLat,
  StopArea,
  StopTime,
  Terminus,
  Trip,
} from "@rouen-bus/core";
import { simplifyPolyline } from "./simplify-polyline.ts";

export interface LineDetailsSources {
  /** Lignes indexées par route_id, dans l'ordre du réseau (buildLines). */
  lines: ReadonlyMap<string, Line>;
  stopAreas: readonly StopArea[];
  trips: readonly Trip[];
  stopTimes: Iterable<StopTime> | AsyncIterable<StopTime>;
  /** Points de chaque shape par rang croissant, indexés par shape_id (loadShapes). */
  shapes?: ReadonlyMap<string, readonly LonLat[]>;
  /** Reçoit le nombre de trajets sans shape, à shape absente de shapes ou de moins de deux points. */
  counter?: { shapeless: number };
}

/**
 * Part minimale des trajets d'un sens qu'un terminus doit recevoir pour entrer dans les terminus
 * principaux et le libellé. Écarte les trajets partiels rares (Saint-Julien sur le Métro).
 */
const MAIN_TERMINUS_SHARE = 0.1;

/** Écart maximal du tracé simplifié au chemin publié. */
const TRACE_TOLERANCE_METERS = 2;

/** 5 décimales : environ 1 m. */
function roundCoordinate(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}

/** Variante : suite de zones d'arrêt desservies, avec ses trajets. */
interface Variant {
  areaIds: string[];
  trips: { serviceId: string; shapeId: string | null; minutes: number[] }[];
}

/**
 * Fichier de chaque ligne, dans l'ordre du réseau : arrêts ordonnés par sens, terminus et grille
 * horaire tous services confondus. Une ligne sans trajet a un fichier sans sens.
 */
export async function buildLineDetails({
  lines,
  stopAreas,
  trips,
  stopTimes,
  shapes = new Map(),
  counter = { shapeless: 0 },
}: LineDetailsSources): Promise<LineDetails[]> {
  const tripById = new Map(trips.map((trip) => [trip.tripId, trip]));
  const areaById = new Map(stopAreas.map((area) => [area.id, area]));
  const areaOfStop = new Map(
    stopAreas.flatMap((area) => area.platformIds.map((stopId) => [stopId, area.id] as const)),
  );

  const areaIndex = new Map(stopAreas.map((area, index) => [area.id, index]));

  // Un tableau plat par trajet (stop_sequence, indice de zone, minutes, …) : un objet par
  // horaire pèserait des centaines de Mo sur le flux entier.
  const callsByTrip = new Map<string, number[]>();
  for await (const stopTime of stopTimes) {
    const trip = tripById.get(stopTime.tripId);
    const areaId = areaOfStop.get(stopTime.stopId);
    const time = stopTime.departureTime ?? stopTime.arrivalTime;
    if (!trip || !lines.has(trip.routeId) || !areaId || time === null) continue;
    const calls = callsByTrip.get(trip.tripId) ?? [];
    callsByTrip.set(trip.tripId, calls);
    calls.push(stopTime.stopSequence, areaIndex.get(areaId) ?? -1, Math.round(time / 60));
  }

  // route_id, puis clé de sens, puis suite de zones d'arrêt.
  const variantsByRoute = new Map<string, Map<string, Map<string, Variant>>>();
  for (const [tripId, flat] of callsByTrip) {
    const trip = tripById.get(tripId) as Trip;
    callsByTrip.delete(tripId);
    const calls = Array.from({ length: flat.length / 3 }, (_, i) => ({
      sequence: flat[3 * i] ?? 0,
      areaId: stopAreas[flat[3 * i + 1] ?? -1]?.id ?? "",
      minutes: flat[3 * i + 2] ?? 0,
    })).sort((a, b) => a.sequence - b.sequence);
    const areaIds = calls.map((call) => call.areaId);
    const directions = variantsByRoute.get(trip.routeId) ?? new Map<string, Map<string, Variant>>();
    variantsByRoute.set(trip.routeId, directions);
    const directionKey = String(trip.directionId);
    const variants = directions.get(directionKey) ?? new Map<string, Variant>();
    directions.set(directionKey, variants);
    const key = areaIds.join("\n");
    const variant = variants.get(key) ?? { areaIds, trips: [] };
    variants.set(key, variant);
    variant.trips.push({
      serviceId: trip.serviceId,
      shapeId: trip.shapeId,
      minutes: calls.map((call) => call.minutes),
    });
  }

  const lineRank = new Map([...lines.keys()].map((routeId, rank) => [routeId, rank]));
  const namesCount = new Map<string, number>();
  for (const area of stopAreas) namesCount.set(area.name, (namesCount.get(area.name) ?? 0) + 1);

  const terminus = (areaId: string): Terminus => {
    const area = areaById.get(areaId);
    return { stopAreaId: areaId, name: area?.name ?? areaId, commune: area?.commune?.name ?? null };
  };
  const labelOf = (termini: readonly Terminus[]): string =>
    joinWithOr(
      termini.map((t) =>
        (namesCount.get(t.name) ?? 0) > 1 && t.commune !== null
          ? `${t.name} (${t.commune})`
          : t.name,
      ),
    );

  // Une shape sert à de nombreux trajets, souvent de plusieurs lignes : simplifiée une fois.
  const simplifiedShapes = new Map<string, LonLat[]>();
  const traceOf = (variants: readonly Variant[]): LonLat[][] => {
    const polylines = new Map<string, LonLat[]>();
    for (const variant of variants) {
      let stopToStop: LonLat[] | undefined;
      for (const { shapeId } of variant.trips) {
        let polyline: LonLat[] = [];
        if (shapeId !== null) {
          const shape = shapes.get(shapeId);
          polyline = simplifiedShapes.get(shapeId) ?? (shape ? tracePolyline(shape) : []);
          simplifiedShapes.set(shapeId, polyline);
        }
        if (polyline.length < 2) {
          counter.shapeless++;
          stopToStop ??= tracePolyline(
            variant.areaIds.flatMap((areaId) => {
              const area = areaById.get(areaId);
              return area ? [[area.lon, area.lat] as const] : [];
            }),
          );
          polyline = stopToStop;
        }
        if (polyline.length >= 2) polylines.set(JSON.stringify(polyline), polyline);
      }
    }
    return [...polylines.values()];
  };

  return [...lines].map(([routeId, line]) => {
    const directionVariants = [
      ...(variantsByRoute.get(routeId) ?? new Map<string, Map<string, Variant>>()).entries(),
    ]
      .map(([key, variants]) => ({
        direction: key === "null" ? null : (Number(key) as 0 | 1),
        variants: [...variants.values()].sort(
          (a, b) =>
            b.trips.length - a.trips.length ||
            b.areaIds.length - a.areaIds.length ||
            compare(a.areaIds.join("\n"), b.areaIds.join("\n")),
        ),
      }))
      .sort((a, b) => (a.direction ?? 2) - (b.direction ?? 2));

    const services = [
      ...new Set(
        directionVariants.flatMap(({ variants }) =>
          variants.flatMap((variant) => variant.trips.map((t) => t.serviceId)),
        ),
      ),
    ].sort(compare);
    const serviceIndex = new Map(services.map((serviceId, index) => [serviceId, index]));

    const directions = directionVariants.map(({ direction, variants }): LineDirection => {
      const { stops, rows } = mergeVariants(variants.map((variant) => variant.areaIds));
      const to = mainTermini(variants, (areaIds) => areaIds[areaIds.length - 1]).map(terminus);
      const timed = variants.flatMap((variant, variantIndex) =>
        variant.trips.map((t) => ({
          service: serviceIndex.get(t.serviceId) ?? -1,
          variant: variantIndex,
          rows: rows[variantIndex] ?? [],
          minutes: t.minutes,
        })),
      );
      const keyOf = referenceTimes(timed);
      const lineTrips = timed
        .map((t, index) => ({ ...t, key: keyOf[index] ?? 0 }))
        .sort(
          (a, b) =>
            a.key - b.key ||
            (a.minutes[0] ?? 0) - (b.minutes[0] ?? 0) ||
            a.variant - b.variant ||
            a.service - b.service,
        )
        .map(
          (t): LineTrip => [
            t.service,
            t.variant,
            t.minutes[0] ?? 0,
            ...t.minutes.slice(1).map((minutes, i) => minutes - (t.minutes[i] ?? 0)),
          ],
        );
      return {
        direction,
        label: labelOf(to),
        from: mainTermini(variants, (areaIds) => areaIds[0]).map(terminus),
        to,
        stops,
        variants: rows,
        trips: lineTrips,
        trace: traceOf(variants),
      };
    });

    const served = [...new Set(directions.flatMap((direction) => direction.stops))].sort(compare);
    const lineStopAreas = Object.fromEntries(
      served.map((areaId): [string, LineStopArea] => {
        const area = areaById.get(areaId);
        if (!area) throw new Error(`Zone d'arrêt ${areaId} desservie par ${line.id} mais absente`);
        return [
          areaId,
          {
            name: area.name,
            commune: area.commune?.name ?? null,
            lat: roundCoordinate(area.lat),
            lon: roundCoordinate(area.lon),
            connections: area.routeIds
              .filter((other) => other !== routeId && lines.has(other))
              .sort((a, b) => (lineRank.get(a) ?? 0) - (lineRank.get(b) ?? 0))
              .map((other) => lines.get(other)?.id ?? other),
          },
        ];
      }),
    );

    return { line, services, stopAreas: lineStopAreas, directions };
  });
}

/** Polyligne simplifiée puis arrondie, sans point répété après arrondi. */
function tracePolyline(points: readonly LonLat[]): LonLat[] {
  const rounded: LonLat[] = [];
  for (const [lon, lat] of simplifyPolyline(points, TRACE_TOLERANCE_METERS)) {
    const point = [roundCoordinate(lon), roundCoordinate(lat)] as const;
    const previous = rounded.at(-1);
    if (previous?.[0] !== point[0] || previous[1] !== point[1]) rounded.push(point);
  }
  return rounded;
}

/**
 * Clé de tri chronologique de chaque trajet : son heure estimée au rang desservi par le plus de
 * trajets. Un trajet qui ne dessert pas ce rang s'y ramène par l'écart médian observé entre ses
 * rangs et ce rang sur les autres trajets, de proche en proche. Trier par heure de départ
 * placerait un trajet parti tôt d'une branche lointaine avant un trajet qui le précède au tronc.
 */
function referenceTimes(
  trips: readonly { rows: readonly number[]; minutes: readonly number[] }[],
): number[] {
  const served = new Map<number, number>();
  for (const trip of trips)
    for (const row of trip.rows) served.set(row, (served.get(row) ?? 0) + 1);
  const reference = [...served].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
  // Écart médian à ajouter à l'heure d'un rang pour obtenir l'heure au rang de référence.
  const offsets = new Map<number, number>(reference === undefined ? [] : [[reference, 0]]);
  const estimate = (trip: (typeof trips)[number]): number | undefined => {
    const known = trip.rows.flatMap((row, i) => {
      const offset = offsets.get(row);
      return offset === undefined ? [] : [(trip.minutes[i] ?? 0) + offset];
    });
    return known.length === 0 ? undefined : median(known);
  };
  for (;;) {
    const samples = new Map<number, number[]>();
    for (const trip of trips) {
      const time = estimate(trip);
      if (time === undefined) continue;
      trip.rows.forEach((row, i) => {
        if (offsets.has(row)) return;
        const deltas = samples.get(row) ?? [];
        samples.set(row, deltas);
        deltas.push(time - (trip.minutes[i] ?? 0));
      });
    }
    if (samples.size === 0) break;
    for (const [row, deltas] of samples) offsets.set(row, median(deltas));
  }
  return trips.map((trip) => estimate(trip) ?? trip.minutes[0] ?? 0);
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
}

/** Terminus d'au moins MAIN_TERMINUS_SHARE des trajets, du plus au moins fréquent, le premier toujours gardé. */
function mainTermini(
  variants: readonly Variant[],
  pick: (areaIds: readonly string[]) => string | undefined,
): string[] {
  const counts = new Map<string, number>();
  let total = 0;
  for (const variant of variants) {
    const areaId = pick(variant.areaIds);
    if (areaId === undefined) continue;
    counts.set(areaId, (counts.get(areaId) ?? 0) + variant.trips.length);
    total += variant.trips.length;
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1] || compare(a[0], b[0]))
    .filter(([, count], index) => index === 0 || count >= total * MAIN_TERMINUS_SHARE)
    .map(([areaId]) => areaId);
}

/**
 * Fusionne les suites de zones d'arrêt des variantes, la plus fréquente d'abord, en une seule
 * liste ordonnée. Chaque variante s'aligne sur la liste déjà fusionnée par leur plus longue
 * sous-suite commune ; ses arrêts non alignés s'insèrent entre les arrêts alignés qui les
 * encadrent, après ceux déjà présents à cet endroit. Renvoie aussi les rangs de chaque variante.
 */
function mergeVariants(variants: readonly (readonly string[])[]): {
  stops: string[];
  rows: number[][];
} {
  // Les rangs ne sont connus qu'à la fin : on manipule des nœuds, indexés en dernier.
  type Node = { areaId: string };
  let merged: Node[] = [];
  const nodesOfVariant: Node[][] = [];
  for (const areaIds of variants) {
    const pairs = longestCommonSubsequence(
      merged.map((node) => node.areaId),
      areaIds,
    );
    const next: Node[] = [];
    const nodes: Node[] = [];
    let i = 0;
    let j = 0;
    for (const [mi, vj] of [...pairs, [merged.length, areaIds.length] as const]) {
      next.push(...merged.slice(i, mi));
      for (const areaId of areaIds.slice(j, vj)) {
        const node = { areaId };
        next.push(node);
        nodes.push(node);
      }
      const anchor = merged[mi];
      if (anchor) {
        next.push(anchor);
        nodes.push(anchor);
      }
      i = mi + 1;
      j = vj + 1;
    }
    merged = next;
    nodesOfVariant.push(nodes);
  }
  const rowOf = new Map(merged.map((node, row) => [node, row]));
  return {
    stops: merged.map((node) => node.areaId),
    rows: nodesOfVariant.map((nodes) => nodes.map((node) => rowOf.get(node) ?? -1)),
  };
}

/** Couples d'indices (a, b) d'une plus longue sous-suite commune, croissants. */
function longestCommonSubsequence(
  a: readonly string[],
  b: readonly string[],
): (readonly [number, number])[] {
  const width = b.length + 1;
  // lengths[i * width + j] : longueur de la plus longue sous-suite commune de a[i:] et b[j:].
  const lengths = new Uint16Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lengths[i * width + j] =
        a[i] === b[j]
          ? (lengths[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(lengths[(i + 1) * width + j] ?? 0, lengths[i * width + j + 1] ?? 0);
    }
  }
  const pairs: (readonly [number, number])[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if ((lengths[(i + 1) * width + j] ?? 0) >= (lengths[i * width + j + 1] ?? 0)) {
      i++;
    } else {
      j++;
    }
  }
  return pairs;
}

/** « A », « A ou B », « A, B ou C ». */
function joinWithOr(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} ou ${names[names.length - 1]}`;
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
