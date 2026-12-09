import type { AddLayerObject } from "maplibre-gl";
import { Link } from "../router/Router.tsx";
import type { StopCollection, StopFeature } from "./lineMapData.ts";
import styles from "./MapPopup.module.css";
import { CASING_COLOR, type ColorScheme, type MapOverlay } from "./mapStyle.ts";

export const STOPS_OVERLAY_ID = "stops";

/** Remplissage des zones d'arrêt : blanc sur les deux fonds, comme sur les plans du réseau. */
export const STOP_FILL = "#FFFFFF";

type CirclePaint = NonNullable<Extract<AddLayerObject, { type: "circle" }>["paint"]>;
type Radius = NonNullable<CirclePaint["circle-radius"]>;

/** Rayon selon le zoom, plus grand pour un terminus. `extra` ajoute le liseré. */
const radius = (extra: number): Radius => [
  "interpolate",
  ["linear"],
  ["zoom"],
  11,
  ["case", ["get", "terminus"], 6 + extra, 3.5 + extra],
  16,
  ["case", ["get", "terminus"], 9 + extra, 6 + extra],
];

const STROKE: Radius = ["interpolate", ["linear"], ["zoom"], 11, 1.5, 16, 2.5];

/**
 * Zones d'arrêt du sens : cercles blancs cerclés de la couleur de la ligne, sur un liseré qui les
 * détache du fond pour les lignes blanches et jaune pâle. Un appui ouvre leur bulle.
 */
export function stopsOverlay(
  stops: StopCollection,
  color: string,
  scheme: ColorScheme,
): MapOverlay {
  const byId = new Map(stops.features.map((feature) => [feature.properties.id, feature]));
  return {
    id: STOPS_OVERLAY_ID,
    data: stops,
    layers: [
      {
        id: "stops-casing",
        type: "circle",
        source: STOPS_OVERLAY_ID,
        // Le liseré dépasse le trait de couleur d'un pixel et demi.
        paint: { "circle-color": CASING_COLOR[scheme], "circle-radius": radius(4) },
      },
      {
        id: "stops-circle",
        type: "circle",
        source: STOPS_OVERLAY_ID,
        paint: {
          "circle-color": STOP_FILL,
          "circle-radius": radius(0),
          "circle-stroke-color": color,
          "circle-stroke-width": STROKE,
        },
      },
    ],
    popup: {
      layers: ["stops-casing"],
      content: (id) => {
        const feature = byId.get(id);
        return feature ? <StopPopup stop={feature.properties} /> : null;
      },
    },
  };
}

function StopPopup({ stop }: { stop: StopFeature["properties"] }) {
  return (
    <div className={styles.popup}>
      <p className={styles.title}>{stop.name}</p>
      {stop.commune && <p className={styles.detail}>{stop.commune}</p>}
      <Link to={{ name: "stop", stopAreaId: stop.id }} className={styles.link}>
        Voir l'arrêt
      </Link>
    </div>
  );
}
