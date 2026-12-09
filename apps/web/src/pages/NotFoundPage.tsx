import { useEffect } from "react";
import { documentTitle, markNotFound } from "../layout/documentTitle.ts";
import { useDocumentTitle } from "../layout/useDocumentTitle.ts";
import { Link } from "../router/Router.tsx";
import styles from "./Page.module.css";
import { Page } from "./Page.tsx";

const COPY = {
  page: { title: "Page introuvable", text: "Cette adresse ne correspond à aucune page." },
  line: { title: "Ligne introuvable", text: "Cette ligne n'existe pas ou plus." },
  stop: { title: "Arrêt introuvable", text: "Cet arrêt n'existe pas ou plus." },
} as const;

export type NotFoundKind = keyof typeof COPY;

/** Adresse inconnue, ou ligne et arrêt absents des données en place. */
export function NotFoundPage({ kind = "page" }: { kind?: NotFoundKind }) {
  const { title, text } = COPY[kind];
  useEffect(() => markNotFound(document), []);
  useDocumentTitle(documentTitle({ name: "notFound" }));
  return (
    <Page title={title} subtitle={text}>
      <ul className={styles.links}>
        <li>
          <Link to={{ name: "home" }} className={styles.link}>
            Revenir à l'accueil
          </Link>
        </li>
        <li>
          <Link to={{ name: "search" }} className={styles.link}>
            Rechercher une ligne ou un arrêt
          </Link>
        </li>
      </ul>
    </Page>
  );
}
