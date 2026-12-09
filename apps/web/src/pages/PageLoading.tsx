import styles from "./Page.module.css";

/** Version minimale, en attendant les états de chargement de #25. */
export function PageLoading() {
  return (
    <p role="status" className={styles.loading}>
      Chargement…
    </p>
  );
}
