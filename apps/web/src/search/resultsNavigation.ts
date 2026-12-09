/** Au-delà, la saisie n'est pas assez précise pour qu'une liste plus longue aide. */
export const MAX_SHOWN_RESULTS = 30;

/** Texte de la zone `role="status"`, lu par les lecteurs d'écran une fois la saisie posée. */
export function resultCountMessage(total: number): string {
  if (total === 0) return "Aucun résultat.";
  if (total === 1) return "1 résultat.";
  if (total <= MAX_SHOWN_RESULTS) return `${total} résultats.`;
  return `${total} résultats, les ${MAX_SHOWN_RESULTS} premiers sont affichés.`;
}

/** Le champ de saisie, la position d'un résultat, ou null pour un autre contrôle. */
export type FocusPosition = "field" | number;

type ArrowKey = { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean };

/** Élément à focaliser après une touche, null si le navigateur doit la traiter lui-même. */
export function nextFocusIndex(
  event: ArrowKey,
  current: FocusPosition | null,
  resultCount: number,
): FocusPosition | null {
  if (current === null || event.altKey || event.ctrlKey || event.metaKey) return null;
  const index = current === "field" ? -1 : current;
  let next: number;
  if (event.key === "ArrowDown") next = Math.min(index + 1, resultCount - 1);
  else if (event.key === "ArrowUp") next = Math.max(index - 1, -1);
  else return null;
  return next === -1 ? "field" : next;
}
