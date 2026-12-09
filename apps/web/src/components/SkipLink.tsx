import type { ReactNode } from "react";
import styles from "./SkipLink.module.css";

type FocusTarget = { focus: () => void };

/**
 * Place le focus sur la cible sans suivre l'ancre : le hash ajouterait une entrée à l'historique
 * et « Précédent » demanderait deux appuis. Sans cible, le navigateur suit l'ancre.
 */
export function skipTo(
  event: { preventDefault: () => void },
  find: (id: string) => FocusTarget | null,
  targetId: string,
): void {
  const target = find(targetId);
  if (target === null) return;
  event.preventDefault();
  target.focus();
}

/**
 * Lien de saut, hors de l'écran jusqu'au focus clavier. La cible porte `tabIndex={-1}`. Ancre
 * native pour rester utilisable sans JavaScript : le routeur ignore le hash.
 */
export function SkipLink({ targetId, children }: { targetId: string; children: ReactNode }) {
  return (
    <a
      href={`#${targetId}`}
      className={styles.skipLink}
      onClick={(event) => skipTo(event, (id) => document.getElementById(id), targetId)}
    >
      {children}
    </a>
  );
}
