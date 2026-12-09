/** Demi-côté de la zone de toucher autour d'un appui : 44 px de côté (WCAG 2.5.5). */
export const TOUCH_RADIUS = 22;

type Candidate = {
  id: string;
  point: { x: number; y: number };
  /** Le plus élevé l'emporte dans la zone, quelle que soit la distance. 0 par défaut. */
  priority?: number;
};

/**
 * Élément le plus prioritaire d'un appui, puis le plus proche, s'il est à moins de `within`
 * pixels sur chaque axe.
 */
export function nearestFeature<C extends Candidate>(
  candidates: readonly C[],
  at: { x: number; y: number },
  within: number,
): C | null {
  let best: C | null = null;
  let bestPriority = -Infinity;
  let bestDistance = Infinity;
  for (const candidate of candidates) {
    const dx = candidate.point.x - at.x;
    const dy = candidate.point.y - at.y;
    if (Math.abs(dx) > within || Math.abs(dy) > within) continue;
    const priority = candidate.priority ?? 0;
    const distance = dx * dx + dy * dy;
    if (priority > bestPriority || (priority === bestPriority && distance < bestDistance)) {
      [best, bestPriority, bestDistance] = [candidate, priority, distance];
    }
  }
  return best;
}
