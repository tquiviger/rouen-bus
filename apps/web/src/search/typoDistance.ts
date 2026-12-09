/**
 * Nombre minimal de fautes (insertion, suppression, substitution, inversion de deux lettres
 * voisines) pour que `query` devienne un début de `word`. null au-delà de `maxTypos`.
 */
export function prefixTypoDistance(query: string, word: string, maxTypos: number): number | null {
  // Lignes i-2, i-1 et i de la matrice de Damerau-Levenshtein restreinte (OSA).
  let beforePrevious: number[] = [];
  let previous = Array.from({ length: word.length + 1 }, (_, j) => j);
  for (let i = 1; i <= query.length; i++) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= word.length; j++) {
      const substitution = query[i - 1] === word[j - 1] ? 0 : 1;
      let cost = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + substitution,
      );
      if (i > 1 && j > 1 && query[i - 1] === word[j - 2] && query[i - 2] === word[j - 1]) {
        cost = Math.min(cost, (beforePrevious[j - 2] ?? 0) + 1);
      }
      current[j] = cost;
      rowMin = Math.min(rowMin, cost);
    }
    if (rowMin > maxTypos) return null;
    beforePrevious = previous;
    previous = current;
  }
  // Le début de `word` le plus proche de la saisie, quelle que soit sa longueur.
  const distance = Math.min(...previous);
  return distance <= maxTypos ? distance : null;
}
