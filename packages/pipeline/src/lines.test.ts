import type { Route } from "@rouen-bus/core";
import { describe, expect, it } from "vitest";
import { buildLines } from "./lines.ts";

function route(routeId: string, shortName: string, type = 3): Route {
  return {
    routeId,
    agencyId: routeId.slice(0, routeId.indexOf(":")),
    shortName,
    longName: `Ligne ${shortName}`,
    type,
    color: "#E6007E",
    textColor: "#FFFFFF",
  };
}

describe("buildLines", () => {
  it("classe les lignes dans l'ordre du réseau : Métro, T, F, numérotées, puis les autres", () => {
    const routes = [
      route("TCAR:98", "Noctambus"),
      route("TCAR:10", "10"),
      route("TAE:A", "A"),
      route("TCAR:02", "F2"),
      route("TCAR:95", "T5"),
      route("TCAR:530", "530"),
      route("TCAR:90", "Métro", 1),
      route("TCAR:91", "T1"),
      route("TAE:F9", "F9"),
      route("TCAR:01", "F1"),
      route("TCAR:99", "Calypso", 4),
      route("TCAR:27", "27"),
    ];

    const lines = [...buildLines(routes).values()];

    expect(lines.map((line) => line.shortName)).toEqual([
      "Métro",
      "T1",
      "T5",
      "F1",
      "F2",
      "F9",
      "10",
      "27",
      "530",
      "A",
      "Calypso",
      "Noctambus",
    ]);
  });

  it("départage deux lignes de même nom court par leur identifiant", () => {
    const lines = [...buildLines([route("TNI:26", "26"), route("TCAR:26", "26")]).values()];

    expect(lines.map((line) => line.id)).toEqual(["tcar-26", "tni-26"]);
  });

  it("garde le nom, les couleurs et le mode de la ligne, avec un identifiant d'URL", () => {
    const lines = [
      ...buildLines([route("TCAR:90", "Métro", 1), route("TCAR:99", "Calypso", 4)]).values(),
    ];

    expect(lines).toEqual([
      {
        id: "tcar-90",
        shortName: "Métro",
        longName: "Ligne Métro",
        color: "#E6007E",
        textColor: "#FFFFFF",
        mode: "metro",
      },
      expect.objectContaining({ id: "tcar-99", mode: "ferry" }),
    ]);
  });

  it("indexe les lignes par route_id et suffixe un identifiant qui en percuterait un autre", () => {
    const lines = buildLines([route("TCAR:A-B", "1"), route("TCAR:A:B", "2")]);

    expect(lines.get("TCAR:A-B")?.id).toBe("tcar-a-b");
    expect(lines.get("TCAR:A:B")?.id).toMatch(/^tcar-a-b-[0-9a-f]{6}$/);
  });

  it("classe en « other » un mode que l'interface ne distingue pas", () => {
    const line = buildLines([route("SNCF:1", "TER", 2)]).get("SNCF:1");

    expect(line?.mode).toBe("other");
  });
});
