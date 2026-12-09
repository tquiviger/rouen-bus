// Seul module à importer MapLibre (en valeur) : chargé à la demande par LineMapPanel, il reste
// hors du JS initial des pages (#27). Sans test unitaire, MapLibre ne tournant pas sans WebGL.
import "maplibre-gl/dist/maplibre-gl.css";
import {
  type AddLayerObject,
  type GeoJSONSource,
  type LngLatBoundsLike,
  Map as MapLibreMap,
  type MapMouseEvent,
  NavigationControl,
  type PointLike,
  Popup,
  setWorkerUrl,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useColorScheme } from "./colorScheme.ts";
import { nearestFeature, TOUCH_RADIUS } from "./hitTest.ts";
import styles from "./LineMap.module.css";
import type { Bounds, LineMapData } from "./lineMapData.ts";
import { focusStopOverlay, type MapFocus } from "./mapFocus.ts";
import {
  FIT_OPTIONS,
  FOCUS_FIT_OPTIONS,
  focusFrame,
  initialCamera,
  isFatalMapError,
} from "./mapRules.ts";
import { basemapStyleUrl, type MapOverlay, traceOverlay } from "./mapStyle.ts";
import { stopsOverlay } from "./stopsOverlay.tsx";
import type { VehicleSummary } from "./vehicleDisplay.ts";
import { useLineVehicles } from "./vehiclePolling.ts";
import { vehiclesOverlay } from "./vehiclesOverlay.ts";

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
  /** Line.id, celui de l'URL : la carte suit les véhicules de la ligne tant qu'elle est montée. */
  lineId: string;
  /** direction_id du sens affiché, null s'il n'est pas connu : tous les véhicules. */
  direction: 0 | 1 | null;
  onOutcome: (outcome: MapOutcome) => void;
  /** Résumé des véhicules, à chaque changement de texte. */
  onVehicleSummary: (summary: VehicleSummary) => void;
  /** Zone d'arrêt d'où la carte est ouverte (page arrêt). Sans elle, la carte de la page ligne. */
  focus?: MapFocus | undefined;
};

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

/** Fond de carte OpenFreeMap, tracé du sens, ses zones d'arrêt et ses véhicules. */
export default function LineMap({
  data,
  color,
  lineId,
  direction,
  onOutcome,
  onVehicleSummary,
  focus,
}: LineMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  // Faux jusqu'au style.load de chaque style : le premier, puis celui de chaque changement de thème.
  const styleLoaded = useRef(false);
  const scheme = useColorScheme();
  const vehicles = useLineVehicles(lineId, direction, focus);
  const focusStopArea = focus?.stopArea;
  const lineOverlays = useMemo(
    () => [
      traceOverlay(data.trace, color, scheme),
      stopsOverlay(data.stops, color, scheme),
      ...(focusStopArea ? [focusStopOverlay(focusStopArea, color, scheme)] : []),
    ],
    [data.trace, data.stops, color, scheme, focusStopArea],
  );
  const labels = focus !== undefined;
  const allOverlays = useMemo(
    () => [
      ...lineOverlays,
      vehiclesOverlay(vehicles.vehicles, color, scheme, data.termini, { labels }),
    ],
    [lineOverlays, vehicles.vehicles, color, scheme, data.termini, labels],
  );

  const summaryListener = useRef(onVehicleSummary);
  summaryListener.current = onVehicleSummary;
  const { status, age } = vehicles.summary;
  useEffect(() => summaryListener.current({ status, age }), [status, age]);
  // Lus par les écouteurs de MapLibre, posés une fois à la création.
  const latest = useRef({ overlays: allOverlays, onOutcome, scheme, bounds: data.bounds, focus });
  latest.current = { overlays: allOverlays, onOutcome, scheme, bounds: data.bounds, focus };

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const camera = initialCamera(latest.current.bounds, latest.current.focus);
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
    // En bas : en haut à droite, les boutons couvraient les bulles sur mobile (#83).
    created.addControl(new NavigationControl({ showCompass: false }), "bottom-right");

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

  // Pas `isStyleLoaded()` : faux tant qu'une tuile charge, il perdrait les véhicules arrivés
  // pendant ce temps. Avant style.load, celui-ci posera les calques les plus récents.
  useEffect(() => {
    if (map.current && styleLoaded.current) syncOverlays(map.current, allOverlays);
  }, [allOverlays]);

  // Une carte mise au point garde le cadrage sur sa zone d'arrêt.
  const framesTrace = focus === undefined;
  const shownBounds = useRef(data.bounds);
  useEffect(() => {
    if (!framesTrace || !map.current || !data.bounds || shownBounds.current === data.bounds) {
      return;
    }
    shownBounds.current = data.bounds;
    map.current.fitBounds(asBounds(data.bounds), FIT_OPTIONS);
  }, [framesTrace, data.bounds]);

  // Une seule fois, au premier véhicule suivi : ensuite l'usager déplace la carte à son gré.
  const [west, south, east, north] =
    (focusStopArea && focusFrame(focusStopArea, vehicles.followed)) ?? [];
  const framedFollowed = useRef(false);
  useEffect(() => {
    if (framedFollowed.current || !map.current) return;
    if (west === undefined || south === undefined || east === undefined || north === undefined) {
      return;
    }
    framedFollowed.current = true;
    map.current.fitBounds([west, south, east, north], FOCUS_FIT_OPTIONS);
  }, [west, south, east, north]);

  const popup = useOverlayPopup(map, allOverlays);

  return (
    <div ref={container} className={styles.map}>
      {popup}
    </div>
  );
}

/** Élément dont la bulle est ouverte : `id` de son calque supplémentaire, sa propriété `id`. */
type Selection = { overlayId: string; featureId: string };

/**
 * Bulle des calques qui en déclarent une (`MapOverlay.popup`). Un appui ouvre celle de l'élément
 * le plus proche dans une zone de 44 px ; ailleurs, il la ferme. Le contenu passe par un
 * portail : il garde le contexte React, routeur compris.
 */
function useOverlayPopup(
  map: RefObject<MapLibreMap | null>,
  overlays: readonly MapOverlay[],
): ReactNode {
  const [node] = useState(() => document.createElement("div"));
  const [selection, setSelection] = useState<Selection | null>(null);
  const popup = useRef<Popup | null>(null);
  const latest = useRef(overlays);
  latest.current = overlays;

  useEffect(() => {
    const current = map.current;
    if (!current) return;
    // Le focus attend le rendu du contenu par le portail : voir l'effet sur `selection`.
    const created = new Popup({
      closeOnClick: false,
      focusAfterOpen: false,
      offset: 14,
      maxWidth: "18rem",
    });
    created.setDOMContent(node).on("close", () => setSelection(null));
    popup.current = created;

    const hit = (point: { x: number; y: number }) => {
      const layers = latest.current
        .flatMap((overlay) => overlay.popup?.layers ?? [])
        .filter((id) => current.getLayer(id));
      if (layers.length === 0) return null;
      const box: [PointLike, PointLike] = [
        [point.x - TOUCH_RADIUS, point.y - TOUCH_RADIUS],
        [point.x + TOUCH_RADIUS, point.y + TOUCH_RADIUS],
      ];
      const candidates = current.queryRenderedFeatures(box, { layers }).flatMap((feature) => {
        const id: unknown = feature.properties.id;
        if (typeof id !== "string" || feature.geometry.type !== "Point") return [];
        const [lng, lat] = feature.geometry.coordinates;
        if (lng === undefined || lat === undefined) return [];
        const point = current.project([lng, lat]);
        const priority =
          latest.current.find((overlay) => overlay.id === feature.source)?.popup?.priority ?? 0;
        return [{ id, overlayId: feature.source, lngLat: { lng, lat }, point, priority }];
      });
      return nearestFeature(candidates, point, TOUCH_RADIUS);
    };

    const onClick = (event: MapMouseEvent) => {
      const found = hit(event.point);
      if (!found) {
        created.remove();
        return;
      }
      setSelection({ overlayId: found.overlayId, featureId: found.id });
      created.setLngLat(found.lngLat);
      if (!created.isOpen()) created.addTo(current);
    };
    // Un test d'appui par image au plus : mousemove part bien plus souvent.
    let frame = 0;
    let hovered = { x: 0, y: 0 };
    const onMove = (event: MapMouseEvent) => {
      hovered = event.point;
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        current.getCanvas().style.cursor = hit(hovered) ? "pointer" : "";
      });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && created.isOpen()) closeKeepingFocus(current, created);
    };
    const container = current.getContainer();
    current.on("click", onClick);
    current.on("mousemove", onMove);
    container.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      current.off("click", onClick);
      current.off("mousemove", onMove);
      container.removeEventListener("keydown", onKeyDown);
      created.remove();
      popup.current = null;
    };
  }, [map, node]);

  const selectedPopup = selection
    ? overlays.find((overlay) => overlay.id === selection.overlayId)?.popup
    : undefined;
  const content = selection ? (selectedPopup?.content(selection.featureId) ?? null) : null;
  const position = selection ? (selectedPopup?.locate?.(selection.featureId) ?? null) : null;

  // Un véhicule saute d'un relevé au suivant : sa bulle ouverte le suit.
  const [lon, lat] = position ?? [];
  useEffect(() => {
    if (lon !== undefined && lat !== undefined && popup.current?.isOpen()) {
      popup.current.setLngLat([lon, lat]);
    }
  }, [lon, lat]);

  // Une bulle ouverte ou déplacée sur un autre élément prend le focus, comme une bulle MapLibre.
  // Sans lien dans le contenu (véhicule), son bouton de fermeture : le focus resterait sinon sur
  // un lien retiré du DOM, donc sur <body>, hors de portée d'Échap.
  useEffect(() => {
    if (!selection) return;
    const target =
      node.querySelector<HTMLElement>("a[href], button") ??
      popup.current?.getElement()?.querySelector<HTMLElement>(".maplibregl-popup-close-button");
    target?.focus();
  }, [node, selection]);

  // Après un changement de sens ou un relevé, l'élément peut ne plus y être : sa bulle se ferme.
  useEffect(() => {
    if (selection && content === null && map.current && popup.current) {
      closeKeepingFocus(map.current, popup.current);
    }
  }, [map, selection, content]);

  return createPortal(content, node);
}

/** Ferme la bulle ; si le focus y était, il revient à la carte au lieu de tomber sur <body>. */
function closeKeepingFocus(map: MapLibreMap, popup: Popup): void {
  const hadFocus = popup.getElement()?.contains(document.activeElement) ?? false;
  popup.remove();
  if (hadFocus) map.getCanvas().focus();
}

type GeoJson = Parameters<GeoJSONSource["setData"]>[0];

/** Données passées à chaque source : les véhicules changent toutes les 30 s, pas le tracé. */
const shownData = new WeakMap<GeoJSONSource, unknown>();

/**
 * Ajoute les sources, icônes et calques absents, remplace les données des sources présentes qui
 * ont changé. Un calque présent garde sa peinture : seul un changement de thème la modifie, et il
 * recharge le style.
 */
function syncOverlays(map: MapLibreMap, overlays: readonly MapOverlay[]): void {
  for (const { id, data, layers, images = [] } of overlays) {
    const source = map.getSource<GeoJSONSource>(id);
    if (source && shownData.get(source) !== data) source.setData(data as GeoJson);
    if (!source) map.addSource(id, { type: "geojson", data: data as GeoJson });
    const added = source ?? map.getSource<GeoJSONSource>(id);
    if (added) shownData.set(added, data);
    const newImages = images.filter((image) => !map.hasImage(image.id));
    for (const image of newImages) {
      map.addImage(image.id, image.draw(), { pixelRatio: image.pixelRatio });
    }
    for (const layer of layers) {
      if (!map.getLayer(layer.id)) map.addLayer(layer);
      else if (newImages.length > 0 && layer.type === "symbol") {
        // Nouvelle couleur sur une carte montée : le calque doit viser les nouvelles icônes.
        const icon = (layer as Extract<AddLayerObject, { type: "symbol" }>).layout?.["icon-image"];
        if (icon !== undefined) map.setLayoutProperty(layer.id, "icon-image", icon);
      }
    }
  }
}
