import { useState } from "react";
import { SearchField } from "../components/SearchField.tsx";
import { Page } from "./Page.tsx";

/** Bouchon : l'index et les résultats arrivent avec #19. */
export function SearchPage() {
  const [query, setQuery] = useState("");
  return (
    <Page title="Recherche">
      <SearchField label="Ligne ou arrêt" value={query} onChange={setQuery} />
    </Page>
  );
}
