import { type ReactNode, useId } from "react";
import styles from "./List.module.css";

export type ListProps = {
  /** Libellé de section affiché en capitales au-dessus de la liste, qui la nomme aussi. */
  title?: string;
  children: ReactNode;
};

/** Liste séparée par des filets fins, sans carte ni ombre. */
export function List({ title, children }: ListProps) {
  const titleId = useId();
  return (
    <section className={styles.section}>
      {title !== undefined && (
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
      )}
      <ul aria-labelledby={title === undefined ? undefined : titleId} className={styles.list}>
        {children}
      </ul>
    </section>
  );
}

export function ListItem({ children }: { children: ReactNode }) {
  return <li className={styles.item}>{children}</li>;
}
