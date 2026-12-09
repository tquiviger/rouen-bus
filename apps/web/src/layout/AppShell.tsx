import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { SkipLink } from "../components/SkipLink.tsx";
import { OfflineBanner } from "../offline/OfflineBanner.tsx";
import { Link, useRoute } from "../router/Router.tsx";
import styles from "./AppShell.module.css";
import { type ReportedTitle, shownTitle } from "./documentTitle.ts";
import { SiteFooter } from "./SiteFooter.tsx";
import { ReportTitleContext } from "./useDocumentTitle.ts";

/**
 * En-tête commun (nom de l'app, accès à la recherche), zone de contenu de chaque écran et pied
 * de page des mentions.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const route = useRoute();
  const main = useRef<HTMLElement>(null);
  // Le navigateur garde le même objet Route tant que l'URL ne change pas : comparer les objets
  // suffit, et le double effet de StrictMode au montage ne déplace pas le focus.
  const shownRoute = useRef(route);

  const [reportedTitle, setReportedTitle] = useState<ReportedTitle | null>(null);
  const reportTitle = useCallback((title: string) => setReportedTitle({ route, title }), [route]);

  useEffect(() => {
    document.title = shownTitle(route, reportedTitle);
  }, [route, reportedTitle]);

  useEffect(() => {
    if (shownRoute.current === route) return;
    shownRoute.current = route;
    // Le lecteur d'écran repart du début du nouvel écran et non du lien cliqué. Sauf si l'écran
    // a déjà placé le focus lui-même (champ de recherche) : ses effets passent avant celui-ci.
    if (main.current?.contains(document.activeElement)) return;
    main.current?.focus({ preventScroll: true });
  }, [route]);

  return (
    <>
      <SkipLink targetId="contenu">Aller au contenu</SkipLink>
      <header className={styles.header}>
        <div className={styles.bar}>
          <Link to={{ name: "home" }} className={styles.brand}>
            Rouen Bus
          </Link>
          <Link to={{ name: "search" }} className={styles.search}>
            <SearchIcon />
            Rechercher
          </Link>
        </div>
      </header>
      <OfflineBanner />
      <main ref={main} id="contenu" tabIndex={-1} className={styles.main}>
        <ReportTitleContext value={reportTitle}>{children}</ReportTitleContext>
      </main>
      <SiteFooter meta={__DATA_META__} />
    </>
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
