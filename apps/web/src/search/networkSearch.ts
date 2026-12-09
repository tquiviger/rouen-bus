import type { Line, SearchIndex, SearchStopArea } from "@rouen-bus/core";
import { words } from "./normalize.ts";
import { prefixTypoDistance } from "./typoDistance.ts";

export type SearchResult =
  | { kind: "line"; line: Line }
  | { kind: "stopArea"; stopArea: SearchStopArea; lines: readonly Line[] };

type PreparedLine = {
  result: SearchResult & { kind: "line" };
  /**
   * Nom court sans espaces, puis à partir de chaque mot de plus d'une lettre :
   * « Filo'r Z2 » → filorz2, z2. Sans ce filtre, « r » trouverait toutes les lignes Filo'r.
   */
  compactNames: string[];
};

type PreparedStopArea = {
  result: SearchResult & { kind: "stopArea" };
  /** Chaque mot du nom avec ses formes développées : ["st", "saint"]. */
  nameWords: string[][];
  communeWords: string[];
  sortKey: string;
};

type Scored = {
  result: SearchResult;
  cost: number;
  /** Infinity pour une ligne : à coût égal, elle passe devant les zones d'arrêt. */
  lineCount: number;
  sortKey: string;
};

/** Une ligne nommée exactement par la saisie passe devant tout le reste. */
const EXACT_LINE_COST = -1;
/** Par faute de frappe : une faute pèse plus que les deux pénalités suivantes réunies. */
const TYPO_COST = 3;
/** Mot trouvé dans la commune plutôt que dans le nom de la zone d'arrêt. */
const COMMUNE_COST = 1;
/** Le premier mot saisi ne commence pas le nom. */
const NOT_FIRST_WORD_COST = 1;

const ABBREVIATIONS: Readonly<Record<string, string>> = { st: "saint", ste: "sainte" };

/** Prépare l'index une fois et renvoie la fonction appelée à chaque frappe. */
export function createNetworkSearch(index: SearchIndex): (query: string) => SearchResult[] {
  const lines: PreparedLine[] = index.lines.map((line) => ({
    result: { kind: "line", line },
    compactNames: compactNames(line.shortName),
  }));
  const stopAreas: PreparedStopArea[] = index.stopAreas.map((stopArea) => ({
    result: {
      kind: "stopArea",
      stopArea,
      lines: stopArea.lines.flatMap((position) => index.lines[position] ?? []),
    },
    nameWords: words(stopArea.name).map((word) => {
      const expanded = ABBREVIATIONS[word];
      return expanded === undefined ? [word] : [word, expanded];
    }),
    communeWords: stopArea.commune === null ? [] : words(stopArea.commune),
    sortKey: words(stopArea.name).join(" "),
  }));

  return (query) => {
    const queryWords = words(query);
    if (queryWords.length === 0) return [];

    const compactQuery = queryWords.join("");
    const scored: Scored[] = [];
    // L'ordre du réseau départage les lignes : le tri est stable.
    for (const line of lines) {
      if (!line.compactNames.some((name) => name.startsWith(compactQuery))) continue;
      const cost = line.compactNames.includes(compactQuery) ? EXACT_LINE_COST : 0;
      scored.push({ result: line.result, cost, lineCount: Infinity, sortKey: "" });
    }
    for (const stopArea of stopAreas) {
      const cost = matchCost(queryWords, stopArea);
      if (cost === null) continue;
      scored.push({
        result: stopArea.result,
        cost,
        lineCount: stopArea.result.lines.length,
        sortKey: stopArea.sortKey,
      });
    }
    scored.sort(
      (a, b) =>
        a.cost - b.cost ||
        compareDescending(a.lineCount, b.lineCount) ||
        a.sortKey.localeCompare(b.sortKey),
    );
    return scored.map(({ result }) => result);
  };
}

/** Coût d'une zone d'arrêt pour la saisie, null si un mot saisi n'y correspond pas. */
function matchCost(queryWords: string[], stopArea: PreparedStopArea): number | null {
  let total = 0;
  for (const [position, queryWord] of queryWords.entries()) {
    let best: number | null = null;
    for (const [index, variants] of stopArea.nameWords.entries()) {
      for (const word of variants) {
        const cost = wordCost(queryWord, word);
        if (cost === null) continue;
        const withPosition = position === 0 && index !== 0 ? cost + NOT_FIRST_WORD_COST : cost;
        if (best === null || withPosition < best) best = withPosition;
      }
    }
    for (const word of stopArea.communeWords) {
      const cost = wordCost(queryWord, word);
      if (cost === null) continue;
      const withCommune = cost + COMMUNE_COST + (position === 0 ? NOT_FIRST_WORD_COST : 0);
      if (best === null || withCommune < best) best = withCommune;
    }
    if (best === null) return null;
    total += best;
  }
  return total;
}

function wordCost(queryWord: string, word: string): number | null {
  const expanded = ABBREVIATIONS[queryWord];
  const cost = spellingCost(queryWord, word);
  if (expanded === undefined || cost === 0) return cost;
  const expandedCost = spellingCost(expanded, word);
  return expandedCost === null ? cost : Math.min(cost ?? expandedCost, expandedCost);
}

function spellingCost(queryWord: string, word: string): number | null {
  if (word.startsWith(queryWord)) return 0;
  const maxTypos = queryWord.length >= 8 ? 2 : queryWord.length >= 5 ? 1 : 0;
  if (maxTypos === 0 || word[0] !== queryWord[0]) return null;
  const typos = prefixTypoDistance(queryWord, word, maxTypos);
  return typos === null ? null : typos * TYPO_COST;
}

function compactNames(shortName: string): string[] {
  const nameWords = words(shortName);
  return nameWords
    .map((_, start) => nameWords.slice(start).join(""))
    .filter((_, start) => start === 0 || (nameWords[start]?.length ?? 0) > 1);
}

/** Soustraire deux Infinity donnerait NaN. */
function compareDescending(a: number, b: number): number {
  return a === b ? 0 : a > b ? -1 : 1;
}
