import { DATA_BASE_URL, DATA_META_FILE, type DataMeta } from "@rouen-bus/core";
import { useEffect, useState, useSyncExternalStore } from "react";
import { formatDataDate, formatServiceDate, parisDate } from "../layout/dataDates.ts";
import { connectivity } from "./connectivity.ts";
import { matchOfflineCopy } from "./copyCaches.ts";
import styles from "./OfflineBanner.module.css";
import { type BannerState, createOfflineBannerState } from "./offlineBannerState.ts";

export type { BannerState };

const STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/** Assez souvent pour que la mention des 7 jours ou l'expiration apparaissent sans recharger. */
const CLOCK_MS = 60_000;

export function offlineBannerText(copy: DataMeta | null, now: Date): string {
  if (copy === null) return "Hors ligne.";
  const end = copy.validity?.end;
  if (end !== undefined && parisDate(now) > end) {
    return `Hors ligne. Les horaires enregistrés ont expiré le ${formatServiceDate(end)}. Connectez-vous pour les mettre à jour.`;
  }
  const validUntil = end === undefined ? "" : `, valables jusqu'au ${formatServiceDate(end)}`;
  const stale =
    now.getTime() - new Date(copy.generatedAt).getTime() > STALE_AFTER_MS
      ? " Ils ont peut-être changé depuis."
      : "";
  return `Hors ligne. Horaires théoriques du ${formatDataDate(copy.generatedAt)}${validUntil}.${stale}`;
}

/**
 * Zone live rendue en permanence : seuls le passage hors ligne et le retour du réseau
 * changent son texte, donc seuls eux sont annoncés.
 */
export function OfflineBannerView({ state, now }: { state: BannerState; now: Date }) {
  if (state.status === "online") {
    return (
      <div role="status">
        {state.reconnected && <span className="visually-hidden">Connexion rétablie.</span>}
      </div>
    );
  }
  return (
    <div role="status" className={styles.banner}>
      <p className={styles.text}>{offlineBannerText(state.copy, now)}</p>
    </div>
  );
}

/** Dates de la copie servie hors ligne, qui peuvent différer de celles du shell (pied de page). */
async function readCopyMeta(): Promise<DataMeta | null> {
  if (!("caches" in window)) return null;
  const response = await matchOfflineCopy(
    window.caches,
    new Request(`${DATA_BASE_URL}/${DATA_META_FILE}`),
  );
  return response ? ((await response.json()) as DataMeta) : null;
}

const bannerState = createOfflineBannerState({ connectivity, readCopyMeta });

/** Bandeau hors ligne, sous l'en-tête de tous les écrans. */
export function OfflineBanner() {
  const state = useSyncExternalStore(
    bannerState.subscribe,
    bannerState.getState,
    bannerState.getState,
  );
  const [now, setNow] = useState(() => new Date());

  useEffect(() => bannerState.start(), []);

  const offline = state.status === "offline";
  useEffect(() => {
    if (!offline) return;
    const tick = () => {
      if (!document.hidden) setNow(new Date());
    };
    tick();
    const timer = setInterval(tick, CLOCK_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [offline]);

  return <OfflineBannerView state={state} now={now} />;
}
