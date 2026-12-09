import type { ReactNode } from "react";
import styles from "./Page.module.css";

export type PageProps = {
  title: ReactNode;
  /** Ligne secondaire sous le titre. */
  subtitle?: ReactNode;
  children?: ReactNode;
};

/** Titre d'écran et contenu, avec l'espacement commun à toutes les pages. */
export function Page({ title, subtitle, children }: PageProps) {
  return (
    <div className={styles.page}>
      <hgroup>
        <h1 className={styles.title}>{title}</h1>
        {subtitle !== undefined && <p className={styles.subtitle}>{subtitle}</p>}
      </hgroup>
      {children}
    </div>
  );
}
