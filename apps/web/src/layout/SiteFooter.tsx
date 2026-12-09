import type { DataMeta } from "@rouen-bus/core";
import { formatDataDate, formatServiceDate } from "./dataDates.ts";
import styles from "./SiteFooter.module.css";

/** Jeu de données publié par la Métropole, d'où le pipeline télécharge le GTFS. */
const DATASET_URL =
  "https://www.data.gouv.fr/datasets/donnees-statiques-et-temps-reel-du-reseau-astuce-metropole-rouen-normandie";
const LICENCE_URL = "https://www.data.gouv.fr/pages/legal/licences/etalab-2-0";
const COMMUNES_URL = "https://geo.api.gouv.fr";

// generatedAt est l'instant où le pipeline a récupéré et construit les données, pas la date de
// publication du producteur : le GTFS n'en donne pas (feed_version est un numéro).
function updateSentence(meta: DataMeta | null): string {
  if (meta === null) return "Date de mise à jour indisponible.";
  const retrieved = `Données récupérées le ${formatDataDate(meta.generatedAt)}`;
  return meta.validity === null
    ? `${retrieved}.`
    : `${retrieved}, horaires valables jusqu'au ${formatServiceDate(meta.validity.end)}.`;
}

/** Source et licence des données, fraîcheur des horaires, absence de lien avec le réseau. */
export function SiteFooter({ meta }: { meta: DataMeta | null }) {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <p>
          Horaires et temps réel : <a href={DATASET_URL}>Métropole Rouen Normandie</a>, sous{" "}
          <a href={LICENCE_URL}>Licence Ouverte v2.0</a>. Contours des communes : IGN, via{" "}
          <a href={COMMUNES_URL}>geo.api.gouv.fr</a>.
        </p>
        <p>{updateSentence(meta)}</p>
        <p>
          Rouen Bus est une application indépendante, sans lien avec la Métropole Rouen Normandie ni
          avec l'exploitant du réseau Astuce.
        </p>
      </div>
    </footer>
  );
}
