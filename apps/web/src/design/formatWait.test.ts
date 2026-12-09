import { describe, expect, it } from "vitest";
import { formatWait } from "./formatWait.ts";

// 14 h 00 à Rouen (UTC+1 en décembre).
const now = new Date("2026-12-08T13:00:00Z");
const inSeconds = (seconds: number) => new Date(now.getTime() + seconds * 1000);

describe("formatWait", () => {
  it("affiche « < 1 min » sous une minute", () => {
    expect(formatWait(inSeconds(30), now)).toBe("< 1 min");
  });

  it("affiche les minutes entamées arrondies à l'inférieur", () => {
    expect(formatWait(inSeconds(5 * 60 + 40), now)).toBe("5 min");
  });

  it("affiche encore des minutes à 59 min", () => {
    expect(formatWait(inSeconds(59 * 60 + 59), now)).toBe("59 min");
  });

  it("affiche l'heure de Rouen à partir de 60 min", () => {
    expect(formatWait(inSeconds(60 * 60), now)).toBe("15:00");
  });

  it("affiche « < 1 min » pour un passage déjà dépassé", () => {
    expect(formatWait(inSeconds(-90), now)).toBe("< 1 min");
  });

  it("signale un passage du lendemain", () => {
    const lateEvening = new Date("2026-12-08T22:30:00Z"); // 23 h 30 à Rouen
    const afterMidnight = new Date("2026-12-08T23:45:00Z"); // 00 h 45 le 9 décembre

    expect(formatWait(afterMidnight, lateEvening)).toBe("demain 00:45");
  });

  it("donne la date d'un passage au-delà du lendemain", () => {
    expect(formatWait(new Date("2026-12-10T07:00:00Z"), now)).toBe("10/12 08:00");
  });
});
