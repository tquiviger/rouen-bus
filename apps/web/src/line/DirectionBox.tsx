import { useState } from "react";
import styles from "./DirectionBox.module.css";

export type DirectionBoxProps = {
  from: string;
  to: string;
  /** Absent sur une ligne à un seul sens : pas de bouton d'inversion. */
  onSwap?: (() => void) | undefined;
};

/** Encadré De / Vers du sens affiché, avec le bouton qui inverse le sens. */
export function DirectionBox({ from, to, onSwap }: DirectionBoxProps) {
  // Vide au premier affichage : seule une inversion est annoncée.
  const [hasSwapped, setHasSwapped] = useState(false);
  return (
    <div className={styles.box}>
      {/* Le bouton garde le focus : le nouveau sens est annoncé par cette zone. */}
      <p role="status" className="visually-hidden">
        {hasSwapped ? `Sens : de ${from} vers ${to}` : ""}
      </p>
      <dl className={styles.ends}>
        <div className={styles.end}>
          <dt className={styles.term}>De</dt>
          <dd className={styles.from}>{from}</dd>
        </div>
        <div className={styles.end}>
          <dt className={styles.term}>Vers</dt>
          <dd className={styles.to}>{to}</dd>
        </div>
      </dl>
      {onSwap && (
        <button
          type="button"
          className={styles.swap}
          onClick={() => {
            setHasSwapped(true);
            onSwap();
          }}
        >
          <SwapIcon />
          <span className="visually-hidden">Inverser le sens</span>
        </button>
      )}
    </div>
  );
}

function SwapIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M8 4v15M8 19l-4-4M8 19l4-4M16 20V5M16 5l-4 4M16 5l4 4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
