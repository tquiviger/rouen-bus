/** Demi-côté de la zone de toucher autour d'un appui : 44 px de côté (WCAG 2.5.5). */
export const TOUCH_RADIUS = 22;

type Candidate = { id: string; point: { x: number; y: number } };

/** Élément le plus proche d'un appui, s'il est à moins de `within` pixels sur chaque axe. */
export function nearestFeature<C extends Candidate>(
  candidates: readonly C[],
  at: { x: number; y: number },
  within: number,
): C | null {
  let best: C | null = null;
  let bestDistance = Infinity;
  for (const candidate of candidates) {
    const dx = candidate.point.x - at.x;
    const dy = candidate.point.y - at.y;
    if (Math.abs(dx) > within || Math.abs(dy) > within) continue;
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) [best, bestDistance] = [candidate, distance];
  }
  return best;
}
