import { useEffect, useState } from "react";
import { documentVisibility, startTicker, type Visibility } from "../stop/livePolling.ts";
import type { Termini } from "./lineMapData.ts";
import styles from "./MapPopup.module.css";
import type { OverlayPopup } from "./mapStyle.ts";
import { readingAge, type VehicleCollection, type VehicleFeature } from "./vehicleDisplay.ts";

/** Textes de la bulle d'un véhicule à l'instant `nowMs` du client. */
export function vehiclePopupText(
  vehicle: VehicleFeature["properties"],
  termini: Termini,
  nowMs: number,
): { title: string; age: string } {
  const label = termini[vehicle.direction];
  const ageSeconds = Math.max(0, (nowMs - vehicle.clockOffsetMs) / 1000 - vehicle.timestamp);
  return {
    title: label === undefined ? "Véhicule" : `Vers ${label}`,
    age: `Position relevée il y a ${readingAge(ageSeconds)}`,
  };
}

/**
 * Bulle d'un véhicule : sens et âge de sa position. Elle suit le véhicule d'un relevé à l'autre
 * et se ferme s'il disparaît. Prioritaire sur une zone d'arrêt voisine, qu'il recouvre souvent.
 */
export function vehiclePopup(
  vehicles: VehicleCollection,
  termini: Termini,
  layers: readonly string[],
): OverlayPopup {
  // Un identifiant publié deux fois : le premier seul, pour que la bulle ne saute pas de l'un
  // à l'autre.
  const byId = new Map<string, VehicleFeature>();
  for (const feature of vehicles.features) {
    if (!byId.has(feature.properties.id)) byId.set(feature.properties.id, feature);
  }
  return {
    layers,
    priority: 1,
    locate: (id) => byId.get(id)?.geometry.coordinates ?? null,
    content: (id) => {
      const feature = byId.get(id);
      return feature ? <VehiclePopup vehicle={feature.properties} termini={termini} /> : null;
    },
  };
}

/** Assez souvent pour suivre les paliers de 10 s de `readingAge`. */
const CLOCK_MS = 1000;

/** Horloge de la bulle : chaque seconde, onglet visible seulement. Rend la fonction d'arrêt. */
export function startPopupClock(visibility: Visibility, onTick: () => void): () => void {
  return startTicker(CLOCK_MS, visibility, onTick);
}

// Hors de toute zone live : l'âge change en place sans être annoncé (#26).
function VehiclePopup({
  vehicle,
  termini,
}: {
  vehicle: VehicleFeature["properties"];
  termini: Termini;
}) {
  const [nowMs, setNowMs] = useState(Date.now);
  useEffect(() => startPopupClock(documentVisibility, () => setNowMs(Date.now())), []);
  const { title, age } = vehiclePopupText(vehicle, termini, nowMs);
  return (
    <div className={styles.popup}>
      <p className={styles.title}>{title}</p>
      <p className={styles.detail}>{age}</p>
    </div>
  );
}
