import type { ReactNode } from "react";
import styles from "./Page.module.css";

export type PageProps = {
  title: ReactNode;
  /** Ligne secondaire sous le titre. */
  subtitle?: ReactNode;
  /** Contrôle placé à droite du titre (étoile des favoris). */
  action?: ReactNode;
  children?: ReactNode;
};

/** Titre d'écran et contenu, avec l'espacement commun à toutes les pages. */
export function Page({ title, subtitle, action, children }: PageProps) {
  const heading = (
    <hgroup>
      <h1 className={styles.title}>{title}</h1>
      {subtitle !== undefined && <p className={styles.subtitle}>{subtitle}</p>}
    </hgroup>
  );
  return (
    <div className={styles.page}>
      {action === undefined ? (
        heading
      ) : (
        <div className={styles.header}>
          {heading}
          {action}
        </div>
      )}
      {children}
    </div>
  );
}
