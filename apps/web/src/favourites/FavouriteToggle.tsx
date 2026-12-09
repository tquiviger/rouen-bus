import styles from "./FavouriteToggle.module.css";

export type FavouriteToggleProps = {
  active: boolean;
  /** Ce que le favori désigne : nom de l'arrêt, ou « Métro vers Boulingrin ». */
  label: string;
  onToggle: () => void;
};

/** Étoile d'ajout et de retrait. Son nom reste fixe, aria-pressed porte l'état. */
export function FavouriteToggle({ active, label, onToggle }: FavouriteToggleProps) {
  return (
    <button
      type="button"
      className={styles.toggle}
      aria-pressed={active}
      aria-label={`Favori : ${label}`}
      title={active ? "Retirer des favoris" : "Ajouter aux favoris"}
      onClick={onToggle}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className={styles.star}>
        <path
          d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"
          fill={active ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
