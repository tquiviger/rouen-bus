// Seul module à importer MapLibre (en valeur) : chargé à la demande par LineMapPanel, il reste
// hors du JS initial des pages (#27). Sans test unitaire, MapLibre ne tournant pas sans WebGL.
import "maplibre-gl/dist/maplibre-gl.css";
import {
  type GeoJSONSource,
  type LngLatBoundsLike,
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useMemo, useRef } from "react";
import { useColorScheme } from "./colorScheme.ts";
import styles from "./LineMap.module.css";
import type { Bounds, LineMapData } from "./lineMapData.ts";
import { FIT_OPTIONS, initialCamera, isFatalMapError } from "./mapRules.ts";
import { basemapStyleUrl, type MapOverlay, traceOverlay } from "./mapStyle.ts";

// MapLibre cherche son worker à côté de son propre fichier, que Vite renomme et déplace.
setWorkerUrl(workerUrl);

/** Fin du chargement de la carte. `error` : style du fond de carte injoignable. */
export type MapOutcome =
  | { status: "ready" }
  | { status: "noWebgl" }
  | { status: "error"; error: unknown };

export type LineMapProps = {
  data: LineMapData;
  /** route_color brute de la ligne. */
  color: string;
  /** Sources et calques ajoutés au-dessus du tracé (#78, #81). */
  overlays?: readonly MapOverlay[];
  onOutcome: (outcome: MapOutcome) => void;
};

const NO_OVERLAYS: readonly MapOverlay[] = [];

const LOCALE: Record<string, string> = {
  "AttributionControl.ToggleAttribution": "Afficher ou masquer les sources",
  "AttributionControl.MapFeedback": "Signaler une erreur de la carte",
  "LogoControl.Title": "Logo MapLibre",
  "Map.Title": "Carte",
  "NavigationControl.ZoomIn": "Zoom avant",
  "NavigationControl.ZoomOut": "Zoom arrière",
  "Popup.Close": "Fermer",
};

const asBounds = (bounds: Bounds): LngLatBoundsLike =>
  [...bounds] as [number, number, number, number];

/** Fond de carte OpenFreeMap, tracé du sens et calques supplémentaires. */
export default function LineMap({ data, color, overlays = NO_OVERLAYS, onOutcome }: LineMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  // Faux jusqu'au style.load de chaque style : le premier, puis celui de chaque changement de thème.
  const styleLoaded = useRef(false);
  const scheme = useColorScheme();
  const allOverlays = useMemo(
    () => [traceOverlay(data.trace, color, scheme), ...overlays],
    [data.trace, color, scheme, overlays],
  );
  // Lus par les écouteurs de MapLibre, posés une fois à la création.
  const latest = useRef({ overlays: allOverlays, onOutcome, scheme, bounds: data.bounds });
  latest.current = { overlays: allOverlays, onOutcome, scheme, bounds: data.bounds };

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const camera = initialCamera(latest.current.bounds);
    let created: MapLibreMap;
    try {
      created = new MapLibreMap({
        container: element,
        style: basemapStyleUrl(latest.current.scheme),
        ...("bounds" in camera
          ? { bounds: asBounds(camera.bounds), fitBoundsOptions: camera.fitBoundsOptions }
          : { center: [...camera.center], zoom: camera.zoom }),
        attributionControl: { compact: true },
        locale: LOCALE,
        // Nord toujours en haut : une rotation involontaire au doigt désoriente plus qu'elle n'aide.
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      });
    } catch {
      // Le constructeur lève GPUInitializationError quand le contexte WebGL 2 échoue.
      latest.current.onOutcome({ status: "noWebgl" });
      return;
    }
    created.touchZoomRotate.disableRotation();
    created.keyboard.disableRotation();
    created.addControl(new NavigationControl({ showCompass: false }), "top-right");

    styleLoaded.current = false;
    // Émis au premier style et à chaque changement de thème, qui efface les calques ajoutés.
    created.on("style.load", () => {
      styleLoaded.current = true;
      syncOverlays(created, latest.current.overlays);
    });
    created.on("load", () => latest.current.onOutcome({ status: "ready" }));
    created.on("error", (event) => {
      if (isFatalMapError(event, styleLoaded.current)) {
        latest.current.onOutcome({ status: "error", error: event.error });
      }
    });
    map.current = created;
    return () => {
      created.remove();
      map.current = null;
    };
  }, []);

  const shownScheme = useRef(scheme);
  useEffect(() => {
    if (!map.current || shownScheme.current === scheme) return;
    shownScheme.current = scheme;
    // L'échec de ce nouveau style mène aussi à l'erreur et à « Réessayer ».
    styleLoaded.current = false;
    // Sans diff, MapLibre recharge tout le style et émet style.load, qui remet les calques.
    map.current.setStyle(basemapStyleUrl(scheme), { diff: false });
  }, [scheme]);

  useEffect(() => {
    if (map.current?.isStyleLoaded()) syncOverlays(map.current, allOverlays);
  }, [allOverlays]);

  const shownBounds = useRef(data.bounds);
  useEffect(() => {
    if (!map.current || !data.bounds || shownBounds.current === data.bounds) return;
    shownBounds.current = data.bounds;
    map.current.fitBounds(asBounds(data.bounds), FIT_OPTIONS);
  }, [data.bounds]);

  return <div ref={container} className={styles.map} />;
}

type GeoJson = Parameters<GeoJSONSource["setData"]>[0];

/**
 * Ajoute les sources et calques absents, remplace les données des sources présentes. Un calque
 * présent garde sa peinture : seul un changement de thème la modifie, et il recharge le style.
 */
function syncOverlays(map: MapLibreMap, overlays: readonly MapOverlay[]): void {
  for (const { id, data, layers } of overlays) {
    const source = map.getSource<GeoJSONSource>(id);
    if (source) source.setData(data as GeoJson);
    else map.addSource(id, { type: "geojson", data: data as GeoJson });
    for (const layer of layers) if (!map.getLayer(layer.id)) map.addLayer(layer);
  }
}
