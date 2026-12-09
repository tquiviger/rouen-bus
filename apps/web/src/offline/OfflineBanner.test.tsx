import type { DataMeta } from "@rouen-bus/core";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { type BannerState, OfflineBannerView, offlineBannerText } from "./OfflineBanner.tsx";

const COPY: DataMeta = {
  generatedAt: "2026-12-08T04:12:00.000Z",
  validity: { start: "20261202", end: "20270829" },
};

const at = (iso: string) => new Date(iso);

describe("offlineBannerText", () => {
  it("donne la date des données et la fin de leur période de validité", () => {
    expect(offlineBannerText(COPY, at("2026-12-09T08:00:00Z"))).toBe(
      "Hors ligne. Horaires théoriques du 8 décembre 2026, valables jusqu'au 29 août 2027.",
    );
  });

  it("date les données à l'heure de Paris", () => {
    const lateEvening = { ...COPY, generatedAt: "2026-12-08T23:30:00.000Z" };

    expect(offlineBannerText(lateEvening, at("2026-12-10T08:00:00Z"))).toContain(
      "Horaires théoriques du 9 décembre 2026",
    );
  });

  it("prévient que les horaires ont pu changer après 7 jours", () => {
    expect(offlineBannerText(COPY, at("2026-12-15T04:12:00Z"))).not.toContain("changé");
    expect(offlineBannerText(COPY, at("2026-12-15T04:13:00Z"))).toBe(
      "Hors ligne. Horaires théoriques du 8 décembre 2026, valables jusqu'au 29 août 2027. Ils ont peut-être changé depuis.",
    );
  });

  it("annonce l'expiration le lendemain du dernier jour de validité, à l'heure de Paris", () => {
    expect(offlineBannerText(COPY, at("2027-08-29T21:59:00Z"))).toContain("valables jusqu'au");
    expect(offlineBannerText(COPY, at("2027-08-29T22:00:00Z"))).toBe(
      "Hors ligne. Les horaires enregistrés ont expiré le 29 août 2027. Connectez-vous pour les mettre à jour.",
    );
  });

  it("écrit le premier du mois en toutes lettres", () => {
    const firstOfMonth = {
      generatedAt: "2026-11-01T04:00:00Z",
      validity: { start: "20261101", end: "20261201" },
    };

    expect(offlineBannerText(firstOfMonth, at("2026-11-02T08:00:00Z"))).toBe(
      "Hors ligne. Horaires théoriques du 1er novembre 2026, valables jusqu'au 1er décembre 2026.",
    );
  });

  it("se passe de la fin de validité quand les données n'en donnent pas", () => {
    expect(offlineBannerText({ ...COPY, validity: null }, at("2026-12-09T08:00:00Z"))).toBe(
      "Hors ligne. Horaires théoriques du 8 décembre 2026.",
    );
  });

  it("se limite à l'état hors ligne sans copie sur l'appareil", () => {
    expect(offlineBannerText(null, at("2026-12-09T08:00:00Z"))).toBe("Hors ligne.");
  });
});

describe("OfflineBannerView", () => {
  const render = (state: BannerState) =>
    renderToString(<OfflineBannerView state={state} now={at("2026-12-09T08:00:00Z")} />);

  it("garde une zone live vide en ligne, pour annoncer le passage hors ligne", () => {
    expect(render({ status: "online", reconnected: false })).toMatch(
      /^<div role="status"[^>]*><\/div>$/,
    );
  });

  it("affiche le texte du bandeau hors ligne dans la zone live", () => {
    const html = render({ status: "offline", copy: COPY });

    expect(html).toMatch(/^<div role="status"[^>]*>.*Hors ligne\. Horaires théoriques/);
  });

  it("annonce le retour du réseau sans rien afficher", () => {
    expect(render({ status: "online", reconnected: true })).toMatch(
      /<span class="visually-hidden">Connexion rétablie\.<\/span>/,
    );
  });
});
