import type { DataMeta } from "@rouen-bus/core";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SiteFooter } from "./SiteFooter.tsx";

const META: DataMeta = {
  generatedAt: "2026-12-08T04:12:00.000Z",
  validity: { start: "20261202", end: "20270829" },
};

const render = (meta: DataMeta | null) => renderToString(<SiteFooter meta={meta} />);

describe("SiteFooter", () => {
  it("cite la Métropole comme source, avec le lien du jeu de données et de la licence", () => {
    const html = render(null);

    expect(html).toMatch(
      /<a[^>]*href="https:\/\/www\.data\.gouv\.fr\/datasets\/donnees-statiques-et-temps-reel-du-reseau-astuce-metropole-rouen-normandie"[^>]*>Métropole Rouen Normandie<\/a>/,
    );
    expect(html).toMatch(
      /<a[^>]*href="https:\/\/www\.data\.gouv\.fr\/pages\/legal\/licences\/etalab-2-0"[^>]*>Licence Ouverte v2\.0<\/a>/,
    );
  });

  it("précise que l'app n'est pas officielle", () => {
    expect(render(null)).toContain(
      "Rouen Bus est une application indépendante, sans lien avec la Métropole Rouen Normandie ni avec l&#x27;exploitant du réseau Astuce.",
    );
  });

  it("affiche la date de récupération des données et la fin de validité des horaires", () => {
    expect(render(META)).toContain(
      "Données récupérées le 8 décembre 2026, horaires valables jusqu&#x27;au 29 août 2027.",
    );
  });

  it("date la récupération à l'heure de Paris", () => {
    const lateEvening = { ...META, generatedAt: "2026-12-08T23:30:00.000Z" };

    expect(render(lateEvening)).toContain("Données récupérées le 9 décembre 2026");
  });

  it("omet la validité quand le flux ne la donne pas", () => {
    expect(render({ ...META, validity: null })).toContain("Données récupérées le 8 décembre 2026.");
  });

  it("signale une date indisponible quand les données ont été construites sans métadonnées", () => {
    expect(render(null)).toContain("Date de mise à jour indisponible.");
  });
});
