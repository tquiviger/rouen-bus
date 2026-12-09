import type { Line, LineDetails, LineDirection, Terminus } from "@rouen-bus/core";

/** Rang de la liste des arrêts d'un sens. */
export type StopRow = {
  /** Rang dans LineDirection.stops : une boucle repasse par la même zone d'arrêt. */
  rank: number;
  stopAreaId: string;
  name: string;
  commune: string | null;
  /** Autres lignes de la zone d'arrêt, dans l'ordre du réseau. */
  connections: readonly Line[];
  /**
   * « Vers X » ou « Depuis X » au premier arrêt d'une branche : arrêts desservis par les seules
   * variantes principales qui mènent à X ou en partent. null partout ailleurs.
   */
  sectionLabel: string | null;
  /** Faux quand aucun trajet ne va de l'arrêt précédent à celui-ci : le tracé s'interrompt. */
  linkedToPrevious: boolean;
  /** Premier ou dernier arrêt d'une variante principale. */
  isTerminus: boolean;
};

/** Même seuil que les terminus principaux du pipeline. */
const MAIN_VARIANT_SHARE = 0.1;

type Variant = readonly number[];

/** Contenu de l'encadré De / Vers. */
export function directionEnds(
  details: LineDetails,
  directionIndex: number,
): { from: string; to: string } {
  const direction = details.directions[directionIndex];
  if (!direction) return { from: "", to: "" };
  // Le fichier ne libelle que l'arrivée : le départ reprend le libellé du sens qui y arrive.
  const sameTermini = (a: readonly Terminus[], b: readonly Terminus[]) =>
    a.length === b.length && a.every((terminus, i) => terminus.stopAreaId === b[i]?.stopAreaId);
  const reverse = details.directions.find((other) => sameTermini(other.to, direction.from));
  return {
    from: reverse?.label ?? joinWithOr(terminusNames(direction.from)),
    to: direction.label,
  };
}

/** Noms des terminus, avec la commune quand deux d'entre eux portent le même nom. */
function terminusNames(termini: readonly Terminus[]): string[] {
  return termini.map((terminus) =>
    terminus.commune !== null &&
    termini.some((other) => other !== terminus && other.name === terminus.name)
      ? `${terminus.name} (${terminus.commune})`
      : terminus.name,
  );
}

/** Même forme que LineDirection.label : « A, B ou C ». */
function joinWithOr(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} ou ${names.at(-1)}`;
}

/** Sens affiché après un appui sur le bouton d'inversion, null si la ligne n'en a qu'un. */
export function nextDirection(details: LineDetails, directionIndex: number): number | null {
  const count = details.directions.length;
  return count < 2 ? null : (directionIndex + 1) % count;
}

/** Arrêts d'un sens dans l'ordre du parcours. */
export function stopRows(
  details: LineDetails,
  directionIndex: number,
  linesById: ReadonlyMap<string, Line>,
): StopRow[] {
  const direction = details.directions[directionIndex];
  if (!direction) return [];
  const main = mainVariants(direction);
  const sectionLabels = sectionLabelsByRow(details, direction, main);
  const linkedRows = new Set<number>();
  for (const variant of direction.variants) {
    variant.forEach((row, index) => {
      if (index > 0 && variant[index - 1] === row - 1) linkedRows.add(row);
    });
  }
  const termini = new Set(main.flatMap((variant) => [variant[0], variant.at(-1)]));
  return direction.stops.map((stopAreaId, row) => {
    const area = details.stopAreas[stopAreaId];
    return {
      rank: row,
      stopAreaId,
      name: area?.name ?? stopAreaId,
      commune: area?.commune ?? null,
      connections: (area?.connections ?? []).flatMap((id) => {
        const line = linesById.get(id);
        return line ? [line] : [];
      }),
      sectionLabel: sectionLabels[row] ?? null,
      linkedToPrevious: linkedRows.has(row),
      isTerminus: termini.has(row),
    };
  });
}

/** Variantes portant au moins MAIN_VARIANT_SHARE des trajets du sens. */
function mainVariants(direction: LineDirection): Variant[] {
  const counts = direction.variants.map(() => 0);
  for (const trip of direction.trips) {
    const variant = trip[1] ?? -1;
    counts[variant] = (counts[variant] ?? 0) + 1;
  }
  const total = direction.trips.length;
  return direction.variants.filter(
    (_, index) => total === 0 || (counts[index] ?? 0) >= total * MAIN_VARIANT_SHARE,
  );
}

function sectionLabelsByRow(
  details: LineDetails,
  direction: LineDirection,
  main: Variant[],
): (string | null)[] {
  const stopAt = (row: number | undefined) => direction.stops[row ?? -1];
  const termini = [...direction.from, ...direction.to];
  const terminusName = new Map(
    terminusNames(termini).map((name, index) => [termini[index]?.stopAreaId, name]),
  );

  /** Terminus commun aux variantes `serving`, si aucune des autres n'y aboutit. */
  const exclusiveEnd = (
    serving: Variant[],
    others: Variant[],
    end: (variant: Variant) => number | undefined,
  ): string | null => {
    const ends = new Set(serving.map((variant) => stopAt(end(variant))));
    const [only] = ends;
    if (only === undefined || ends.size !== 1) return null;
    if (others.some((variant) => stopAt(end(variant)) === only)) return null;
    return terminusName.get(only) ?? details.stopAreas[only]?.name ?? only;
  };

  let previousKey: string | null = null;
  return direction.stops.map((_, row) => {
    const serving = main.filter((variant) => variant.includes(row));
    const key = serving.map((variant) => main.indexOf(variant)).join(",");
    const isNewSection = key !== previousKey;
    previousKey = key;
    if (!isNewSection || serving.length === 0 || serving.length === main.length) return null;

    const others = main.filter((variant) => !serving.includes(variant));
    const arrival = exclusiveEnd(serving, others, (variant) => variant.at(-1));
    if (arrival !== null) return `Vers ${arrival}`;
    const departure = exclusiveEnd(serving, others, (variant) => variant[0]);
    return departure === null ? null : `Depuis ${departure}`;
  });
}
