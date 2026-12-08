import { describe, expect, it } from "vitest";
import { type CommuneBoundaries, createCommuneLocator } from "./communes.ts";

type Ring = [number, number][];

/** Carré [lon, lat] de côté `size`, coin sud-ouest en (lon, lat). */
function square(lon: number, lat: number, size: number): Ring {
  return [
    [lon, lat],
    [lon + size, lat],
    [lon + size, lat + size],
    [lon, lat + size],
    [lon, lat],
  ];
}

function feature(
  code: string,
  name: string,
  geometry: CommuneBoundaries["features"][number]["geometry"],
) {
  return { type: "Feature" as const, properties: { code, name }, geometry };
}

describe("createCommuneLocator", () => {
  it("renvoie la commune dont le contour contient le point", () => {
    const communeAt = createCommuneLocator({
      type: "FeatureCollection",
      features: [
        feature("76540", "Rouen", { type: "Polygon", coordinates: [square(1.0, 49.4, 0.1)] }),
        feature("76322", "Le Grand-Quevilly", {
          type: "Polygon",
          coordinates: [square(1.0, 49.3, 0.1)],
        }),
      ],
    });

    expect(communeAt(49.45, 1.05)).toEqual({ code: "76540", name: "Rouen" });
    expect(communeAt(49.35, 1.05)).toEqual({ code: "76322", name: "Le Grand-Quevilly" });
    expect(communeAt(49.55, 1.05)).toBeNull();
  });

  it("attribue un point d'une enclave à la commune enclavée, pas à celle qui l'entoure", () => {
    const communeAt = createCommuneLocator({
      type: "FeatureCollection",
      features: [
        feature("A", "Entourante", {
          type: "Polygon",
          coordinates: [square(1.0, 49.0, 1.0), square(1.4, 49.4, 0.2)],
        }),
        feature("B", "Enclavée", { type: "Polygon", coordinates: [square(1.4, 49.4, 0.2)] }),
      ],
    });

    expect(communeAt(49.5, 1.5)?.name).toBe("Enclavée");
    expect(communeAt(49.2, 1.2)?.name).toBe("Entourante");
  });

  it("cherche dans chaque partie d'un contour en plusieurs morceaux", () => {
    const communeAt = createCommuneLocator({
      type: "FeatureCollection",
      features: [
        feature("A", "Deux rives", {
          type: "MultiPolygon",
          coordinates: [[square(1.0, 49.0, 0.1)], [square(2.0, 49.0, 0.1)]],
        }),
      ],
    });

    expect(communeAt(49.05, 2.05)?.name).toBe("Deux rives");
  });

  it("rattache un point tombé entre deux contours simplifiés à la commune la plus proche", () => {
    // Deux communes séparées par une bande de 0,0002° (environ 15 m en longitude).
    const communeAt = createCommuneLocator({
      type: "FeatureCollection",
      features: [
        feature("A", "Ouest", { type: "Polygon", coordinates: [square(0.9, 49.4, 0.1)] }),
        feature("B", "Est", { type: "Polygon", coordinates: [square(1.0002, 49.4, 0.1)] }),
      ],
    });

    expect(communeAt(49.45, 1.00015)?.name).toBe("Est");
    expect(communeAt(49.45, 1.00005)?.name).toBe("Ouest");
    // À plus de 50 m de tout contour : hors des communes connues.
    expect(communeAt(49.45, 1.101)).toBeNull();
  });

  it("ne rattache rien hors des contours quand l'écart toléré est nul", () => {
    const communeAt = createCommuneLocator(
      {
        type: "FeatureCollection",
        features: [
          feature("A", "Ouest", { type: "Polygon", coordinates: [square(0.9, 49.4, 0.1)] }),
        ],
      },
      { maxGapMeters: 0 },
    );

    expect(communeAt(49.45, 1.00005)).toBeNull();
  });
});
