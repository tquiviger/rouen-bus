import { Page } from "./Page.tsx";

/** Coquille : le contenu arrive avec #23. */
export default function StopPage({ stopAreaId }: { stopAreaId: string }) {
  return <Page title="Arrêt" subtitle={stopAreaId} />;
}
