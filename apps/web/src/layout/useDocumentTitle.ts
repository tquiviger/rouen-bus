import { createContext, useContext, useEffect } from "react";

/** Fourni par AppShell, lié à l'URL affichée. Sans AppShell (tests), le titre est ignoré. */
export const ReportTitleContext = createContext<(title: string) => void>(() => {});

/**
 * Titre d'onglet précis d'un écran chargé ; null garde le titre générique. Signalé à AppShell,
 * qui l'écarte dès que l'URL change.
 */
export function useDocumentTitle(title: string | null): void {
  const report = useContext(ReportTitleContext);
  useEffect(() => {
    if (title !== null) report(title);
  }, [report, title]);
}
