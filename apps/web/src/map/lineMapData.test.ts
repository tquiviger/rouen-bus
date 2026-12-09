import type { LineDetails, LineDirection } from "@rouen-bus/core";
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

  it("cadre sur l'emprise de tout le tracé du sens", () => {
    const points = metroDetails.directions[0]?.trace.flat() ?? [];
    const lons = points.map(([lon]) => lon);
    const lats = points.map(([, lat]) => lat);
    expect(lineMapData(metroDetails, 0).bounds).toEqual([
      Math.min(...lons),
      Math.min(...lats),
      Math.max(...lons),
      Math.max(...lats),
    ]);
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

  it("n'a ni tracé ni emprise pour un sens inconnu", () => {
    expect(lineMapData(metroDetails, 5)).toEqual({
      trace: { type: "FeatureCollection", features: [] },
      bounds: null,
    });
  });
});
