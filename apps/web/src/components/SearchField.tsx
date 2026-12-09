import { useEffect, useId, useRef } from "react";
import styles from "./SearchField.module.css";

export type SearchFieldProps = {
  /** Libellé lu par les lecteurs d'écran, repris comme texte indicatif. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Focus à l'affichage, pour un écran dont la saisie est la seule action. */
  autoFocus?: boolean;
};

/** Champ de recherche contrôlé, avec un bouton pour effacer la saisie. */
export function SearchField({ label, value, onChange, autoFocus = false }: SearchFieldProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);

  // Effet plutôt qu'attribut autofocus : il passe avant celui d'AppShell, qui laisse alors le
  // focus en place au lieu de le mettre sur <main>.
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  return (
    <div className={styles.field}>
      <label htmlFor={id} className="visually-hidden">
        {label}
      </label>
      <SearchIcon />
      <input
        ref={input}
        id={id}
        type="search"
        className={styles.input}
        placeholder={label}
        value={value}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
      {value !== "" && (
        <button
          type="button"
          className={styles.clear}
          aria-label="Effacer la recherche"
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2" />
          </svg>
        </button>
      )}
    </div>
  );
}

function SearchIcon() {
  return (
    <svg className={styles.icon} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
