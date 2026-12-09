import { describe, expect, it } from "vitest";
import { headsignLabel } from "./headsignLabel.ts";

describe("headsignLabel", () => {
  it("retire la commune en capitales", () => {
    expect(headsignLabel("Boulingrin ROUEN")).toBe("Boulingrin");
    expect(headsignLabel("Technopôle SAINT-ETIENNE-DU-ROUVRAY")).toBe("Technopôle");
    expect(headsignLabel("Georges Braque GRAND QUEVILLY")).toBe("Georges Braque");
    expect(headsignLabel("Mairie LA NEUVILLE-CHANT-D'OISEL")).toBe(
      "Mairie La Neuville-Chant-d'Oisel",
    );
  });

  it("garde une girouette sans commune", () => {
    expect(headsignLabel("Bel Air")).toBe("Bel Air");
    expect(headsignLabel("Mairie - École d'YVILLE-SUR-SEINE")).toBe(
      "Mairie - École d'YVILLE-SUR-SEINE",
    );
  });

  it("garde les sigles qui précèdent le nom", () => {
    expect(headsignLabel("CHU Charles Nicolle ROUEN")).toBe("CHU Charles Nicolle");
    expect(headsignLabel("ESIGELEC SAINT-ÉTIENNE-DU-ROUVRAY")).toBe("ESIGELEC");
  });

  it("ne laisse pas de tiret pendant", () => {
    expect(headsignLabel("Marie Curie - MTC ROUEN")).toBe("Marie Curie");
  });

  it("garde la commune en casse normale quand le reste est un nom commun seul", () => {
    expect(headsignLabel("Gare SAINT-ETIENNE-DU-ROUVRAY")).toBe("Gare Saint-Etienne-du-Rouvray");
    expect(headsignLabel("Mairie LE TRAIT")).toBe("Mairie Le Trait");
    expect(headsignLabel("Église SAINT-PAËR")).toBe("Église Saint-Paër");
    expect(headsignLabel("Abbaye JUMIÈGES")).toBe("Abbaye Jumièges");
  });

  it("retire la précision entre parenthèses", () => {
    expect(headsignLabel("École ÉPINAY-SUR-DUCLAIR (matin)")).toBe("École Épinay-sur-Duclair");
  });
});
