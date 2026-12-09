import type { ReactNode } from "react";
import { FAILURE_MESSAGES, type LoadFailure } from "./loadFailure.ts";
import styles from "./States.module.css";

export type ErrorStateProps = {
  failure: LoadFailure;
  onRetry: () => void;
  /** false dans une carte parmi d'autres : une alerte par carte saturerait le lecteur d'écran. */
  announce?: boolean;
  /** Complète le nom du bouton quand plusieurs « Réessayer » se côtoient. */
  retryLabel?: string;
  /** Ce que l'usager peut faire pour éviter l'échec la prochaine fois. */
  hint?: string | undefined;
};

/**
 * Le bouton disparaît dès la relance : le focus part d'abord sur le contenu de l'écran, pour ne
 * pas tomber sur <body>. `onRetry` peut ensuite le placer plus précisément.
 */
export function retryFrom(button: HTMLElement, onRetry: () => void): void {
  button.closest("main")?.focus({ preventScroll: true });
  onRetry();
}

/** Chargement raté : sa cause et un bouton pour relancer. */
export function ErrorState({
  failure,
  onRetry,
  announce = true,
  retryLabel,
  hint,
}: ErrorStateProps) {
  return (
    <div role={announce ? "alert" : undefined} className={styles.error}>
      <p className={styles.message}>{FAILURE_MESSAGES[failure]}</p>
      {hint !== undefined && <p className={styles.message}>{hint}</p>}
      <button
        type="button"
        className={styles.retry}
        onClick={(event) => retryFrom(event.currentTarget, onRetry)}
      >
        Réessayer
        {retryLabel !== undefined && <span className="visually-hidden"> {retryLabel}</span>}
      </button>
    </div>
  );
}

/** Rien à montrer : la raison, et au besoin un lien pour aller plus loin. */
export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <p className={styles.message}>{children}</p>
      {action}
    </div>
  );
}
