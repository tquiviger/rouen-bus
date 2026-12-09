import { Link } from "../router/Router.tsx";
import styles from "./Page.module.css";
import { Page } from "./Page.tsx";

/** Version minimale : la page complète arrive avec #25. */
export function NotFoundPage() {
  return (
    <Page title="Page introuvable" subtitle="Cette adresse ne correspond à aucune page.">
      <p>
        <Link to={{ name: "home" }} className={styles.link}>
          Revenir à l'accueil
        </Link>
      </p>
    </Page>
  );
}
