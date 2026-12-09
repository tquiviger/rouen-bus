import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DepartureRow } from "./DepartureRow.tsx";

// 14 h 00 à Rouen.
const now = new Date("2026-12-08T13:00:00Z");
const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

/** Texte tel que lu par un lecteur d'écran, balises retirées. */
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("DepartureRow", () => {
  it("dit qu'un passage est supprimé, à son horaire", () => {
    const html = renderToString(
      <DepartureRow terminus="Tamarelle" scheduledAt={at(7)} cancelled now={now} />,
    );

    expect(text(html)).toContain("Tamarelle 7 min supprimé");
    expect(html).not.toContain("Horaire théorique");
  });

  it("présente un passage théorique comme tel", () => {
    const html = renderToString(
      <DepartureRow terminus="Tamarelle" scheduledAt={at(7)} now={now} />,
    );

    expect(text(html)).toContain("Tamarelle 7 min Horaire théorique");
    expect(html).not.toContain("Temps réel");
  });

  it("compte l'attente depuis le passage temps réel et signale le retard", () => {
    const html = renderToString(
      <DepartureRow terminus="Tamarelle" scheduledAt={at(5)} realtimeAt={at(8)} now={now} />,
    );

    expect(text(html)).toContain("8 min Temps réel +3 min de retard");
  });

  it("n'affiche pas de retard sous une minute d'écart", () => {
    const html = renderToString(
      <DepartureRow
        terminus="Tamarelle"
        scheduledAt={at(5)}
        realtimeAt={new Date(at(5).getTime() + 20_000)}
        now={now}
      />,
    );

    expect(html).not.toContain("retard");
  });

  it("compte le retard en minutes entières, comme l'attente", () => {
    const html = renderToString(
      <DepartureRow
        terminus="Tamarelle"
        scheduledAt={at(5)}
        realtimeAt={new Date(at(8).getTime() + 50_000)}
        now={now}
      />,
    );

    expect(text(html)).toContain("+3 min de retard");
  });

  it("n'affiche pas d'avance sous une minute d'écart", () => {
    const html = renderToString(
      <DepartureRow
        terminus="Tamarelle"
        scheduledAt={at(5)}
        realtimeAt={new Date(at(5).getTime() - 40_000)}
        now={now}
      />,
    );

    expect(html).not.toContain("avance");
  });

  it("affiche l'heure au-delà d'une heure d'attente", () => {
    const html = renderToString(
      <DepartureRow terminus="Tamarelle" scheduledAt={at(75)} now={now} />,
    );

    expect(text(html)).toContain("15:15");
  });

  it("précède le terminus de la pastille de ligne quand elle est fournie", () => {
    const html = renderToString(
      <DepartureRow
        line={{ shortName: "T2", color: "008F5B", textColor: "ffffff" }}
        terminus="Tamarelle"
        scheduledAt={at(5)}
        now={now}
      />,
    );

    expect(text(html)).toContain("Ligne T2 Tamarelle");
  });
});
