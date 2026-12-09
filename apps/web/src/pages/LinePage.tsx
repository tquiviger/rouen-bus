import { Page } from "./Page.tsx";

/** Coquille : le contenu arrive avec #21 et #22. */
export default function LinePage({ lineId }: { lineId: string }) {
  return <Page title="Ligne" subtitle={lineId} />;
}
