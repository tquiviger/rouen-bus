import type { LineDetails, LineDirection, LineStopArea } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import f8 from "../line/f8.fixture.json" with { type: "json" };
import metro from "../line/metro.fixture.json" with { type: "json" };
import { lineMapData } from "./lineMapData.ts";

const metroDetails = metro as unknown as LineDetails;
const f8Details = f8 as unknown as LineDetails;

describe("lineMapData", () => {
  it("dessine une ligne par polyligne du tracé du sens, branches comprises", () => {
    const { trace } = lineMapData(metroDetails, 0);
    expect(trace.type).toBe("FeatureCollection");
    expect(trace.features.map((feature) => feature.geometry.coordinates)).toEqual(
      metroDetails.directions[0]?.trace,
    );
    expect(trace.features.every((feature) => feature.geometry.type === "LineString")).toBe(true);
  });

  it("suit le sens choisi", () => {
    expect(lineMapData(f8Details, 0).trace.features).toHaveLength(5);
    expect(lineMapData(f8Details, 1).trace.features).toHaveLength(2);
  });

  it("cadre sur l'emprise de tout le tracé du sens et de ses zones d'arrêt", () => {
    const direction = metroDetails.directions[0] as LineDirection;
    const points = [
      ...direction.trace.flat(),
      ...direction.stops.map((id) => {
        const area = metroDetails.stopAreas[id] as LineStopArea;
        return [area.lon, area.lat] as const;
      }),
    ];
    const lons = points.map(([lon]) => lon);
    const lats = points.map(([, lat]) => lat);
    expect(lineMapData(metroDetails, 0).bounds).toEqual([
      Math.min(...lons),
      Math.min(...lats),
      Math.max(...lons),
      Math.max(...lats),
    ]);
  });

  it("étend l'emprise aux zones d'arrêt qui débordent du tracé", () => {
    const direction = metroDetails.directions[0] as LineDirection;
    const first = direction.stops[0] as string;
    const area = metroDetails.stopAreas[first] as LineStopArea;
    const details: LineDetails = {
      ...metroDetails,
      stopAreas: { ...metroDetails.stopAreas, [first]: { ...area, lon: 0.9, lat: 49.6 } },
    };
    const [west, , , north] = lineMapData(details, 0).bounds ?? [];
    expect([west, north]).toEqual([0.9, 49.6]);
  });

  it("ignore une polyligne de moins de deux points, qui ne trace rien", () => {
    const direction = metroDetails.directions[0] as LineDirection;
    const details: LineDetails = {
      ...metroDetails,
      directions: [
        {
          ...direction,
          trace: [
            [[1.1, 49.4]],
            [
              [1, 49],
              [1.2, 49.5],
            ],
          ],
        },
      ],
    };
    const { trace, bounds } = lineMapData(details, 0);
    expect(trace.features).toHaveLength(1);
    expect(bounds).toEqual([1, 49, 1.2, 49.5]);
  });

  it("place un point par zone d'arrêt du sens, avec son nom et sa commune", () => {
    const { stops } = lineMapData(metroDetails, 0);
    const direction = metroDetails.directions[0] as LineDirection;
    expect(stops.type).toBe("FeatureCollection");
    expect(new Set(stops.features.map((feature) => feature.properties.id))).toEqual(
      new Set(direction.stops),
    );
    const braque = stops.features.find((feature) => feature.properties.id === "tcar-st-braqu");
    const area = metroDetails.stopAreas["tcar-st-braqu"];
    expect(braque?.geometry).toEqual({ type: "Point", coordinates: [area?.lon, area?.lat] });
    expect(braque?.properties).toMatchObject({ name: area?.name, commune: area?.commune });
  });

  it("marque les terminus principaux du sens, dessinés au-dessus des autres zones d'arrêt", () => {
    const { stops } = lineMapData(metroDetails, 0);
    const termini = stops.features
      .filter((feature) => feature.properties.terminus)
      .map((feature) => feature.properties.id);
    expect(new Set(termini)).toEqual(new Set(["tcar-st-bouli", "tcar-st-univ2", "tcar-st-braqu"]));
    expect(stops.features.slice(-termini.length).every((f) => f.properties.terminus)).toBe(true);
  });

  it("ne place qu'un point pour une zone d'arrêt desservie deux fois par une boucle", () => {
    const direction = metroDetails.directions[0] as LineDirection;
    const first = direction.stops[0] as string;
    const details: LineDetails = {
      ...metroDetails,
      directions: [{ ...direction, stops: [...direction.stops, first, "inconnue"] }],
    };
    const ids = lineMapData(details, 0).stops.features.map((feature) => feature.properties.id);
    expect(ids.filter((id) => id === first)).toHaveLength(1);
    expect(ids).not.toContain("inconnue");
  });

  it("laisse la zone d'arrêt mise au point à son propre calque, sans toucher à l'emprise", () => {
    const all = lineMapData(metroDetails, 0);
    const focused = lineMapData(metroDetails, 0, "tcar-st-tarts");
    const ids = focused.stops.features.map((feature) => feature.properties.id);
    expect(ids).not.toContain("tcar-st-tarts");
    expect(ids).toHaveLength(all.stops.features.length - 1);
    expect(focused.bounds).toEqual(all.bounds);
  });

  it("n'a ni tracé, ni zone d'arrêt, ni emprise pour un sens inconnu", () => {
    expect(lineMapData(metroDetails, 5)).toMatchObject({
      trace: { type: "FeatureCollection", features: [] },
      stops: { type: "FeatureCollection", features: [] },
      bounds: null,
    });
  });

  it("donne le libellé de chaque sens par direction_id, quel que soit le sens affiché", () => {
    const termini = { 0: "Technopôle ou Georges Braque", 1: "Boulingrin" };
    expect(lineMapData(metroDetails, 0).termini).toEqual(termini);
    expect(lineMapData(metroDetails, 1).termini).toEqual(termini);
  });

  it("n'a pas de libellé pour un sens sans direction_id", () => {
    const details = {
      ...metroDetails,
      directions: metroDetails.directions.map((direction) => ({ ...direction, direction: null })),
    };
    expect(lineMapData(details, 0).termini).toEqual({});
  });

  it("n'a pas de libellé pour un direction_id porté par deux sens", () => {
    const [first, second] = metroDetails.directions as [LineDirection, LineDirection];
    const details = { ...metroDetails, directions: [first, { ...second, direction: 0 as const }] };
    expect(lineMapData(details, 0).termini).toEqual({});
  });
});
