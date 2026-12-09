import type { Line, ServiceDates, StopDepartures, StopRealtime } from "@rouen-bus/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RealtimeDisplayStatus } from "./realtimeDisplay.ts";
import { createPredictions } from "./realtimeJoin.ts";
import { type DirectionKey, isShown, StopBoardView, toggleDirection } from "./StopBoardView.tsx";
import fixture from "./stopBoard.fixture.json" with { type: "json" };
import { createStopBoard, type StopBoard } from "./stopBoard.ts";
import realtimeFixture from "./stopRealtime.fixture.json" with { type: "json" };

const input = (departures: StopDepartures) => ({
  departures,
  serviceDates: fixture.serviceDates as ServiceDates,
  lines: fixture.lines as Line[],
});
const theatre = fixture.stops.theatre as unknown as StopDepartures;

function render(departures: StopDepartures, iso: string, view: "line" | "hour") {
  const now = new Date(iso);
  return renderBoard(createStopBoard(input(departures))(now), now, view, "pending");
}

function renderBoard(
  board: StopBoard,
  now: Date,
  view: "line" | "hour",
  realtime: RealtimeDisplayStatus,
) {
  const html = renderToStaticMarkup(
    <StopBoardView
      board={board}
      now={now}
      view={view}
      realtime={realtime}
      onViewChange={() => {}}
    />,
  );
  // Texte lu par l'usager, balises retirées.
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replaceAll("&lt;", "<")
    .replaceAll("&#x27;", "'");
}

describe("StopBoardView", () => {
  it("affiche par défaut un bloc par ligne et une ligne par sens", () => {
    const text = render(theatre, "2026-12-11T07:00:00Z", "line");
    expect(text).toContain("Ligne Métro");
    expect(text).toContain("Vers Georges Braque ou Technopôle");
    expect(text).toContain("1 min Technopôle 4 min Georges Braque 8 min Technopôle");
    expect(text).toContain("Vers Boulingrin < 1 min 3 min 7 min");
    expect(text.indexOf("Ligne Métro")).toBeLessThan(text.indexOf("Ligne T1"));
    expect(text).toContain("Départ de ligne : l'autre sens a son terminus ici.");
  });

  it("annonce la fin de service d'un sens avec l'heure de reprise", () => {
    const text = render(theatre, "2026-12-11T21:00:00Z", "line");
    expect(text).toContain("Vers Bel Air Fin de service, reprise demain 06:15");
  });

  it("annonce la fin de service de tout l'arrêt", () => {
    const only33 = { ...theatre, groups: theatre.groups.filter((g) => g.line === "tcar-33") };
    expect(render(only33, "2026-12-11T20:00:00Z", "line")).toContain("Fin de service à cet arrêt.");
  });

  it("liste les passages par heure avec leur ligne", () => {
    const text = render(theatre, "2026-12-11T07:00:00Z", "hour");
    expect(text).toContain(
      "Ligne Métro Boulingrin < 1 min Horaire théorique Ligne T1 Mont aux Malades < 1 min",
    );
  });

  it("dit qu'un arrêt n'a aucun passage prévu", () => {
    const empty = { stopAreaId: "tcar-vide", services: [], groups: [] };
    expect(render(empty, "2026-12-11T07:00:00Z", "line")).toContain(
      "Aucun passage prévu à cet arrêt dans les 7 prochains jours.",
    );
  });

  it("place l'action de chaque sens dans sa ligne, avec la ligne et le sens visés", () => {
    const now = new Date("2026-12-11T07:00:00Z");
    const html = renderToStaticMarkup(
      <StopBoardView
        board={createStopBoard(input(theatre))(now)}
        now={now}
        view="line"
        realtime="pending"
        onViewChange={() => {}}
        rowAction={(line, row) => <button type="button">{`${line.id}/${row.direction}`}</button>}
      />,
    );

    const actions = [...html.matchAll(/<button type="button">([^<]+)</g)].map(([, label]) => label);
    expect(actions).toEqual(
      expect.arrayContaining(["tcar-90/0", "tcar-90/1", "tcar-91/0", "tcar-33/1"]),
    );
    // Une action par sens affiché, et seulement dans la vue « Par ligne ».
    expect(actions).toHaveLength(html.match(/Vers <\/span>/g)?.length ?? 0);
  });
});

describe("StopBoardView avec la carte d'un sens", () => {
  const now = new Date("2026-12-11T07:00:00Z");
  const board = createStopBoard(input(theatre))(now);
  const markup = (open: DirectionKey | null) =>
    renderToStaticMarkup(
      <StopBoardView
        board={board}
        now={now}
        view="line"
        realtime="pending"
        onViewChange={() => {}}
        rowAction={(line, row) => (
          <button type="button">{`étoile ${line.id}/${row.direction}`}</button>
        )}
        directionMap={{
          open,
          onToggle: () => {},
          render: (line, row) => <canvas data-map={`${line.id}/${row.direction}`} />,
        }}
      />,
    );
  const disclosures = (html: string) =>
    [
      ...html.matchAll(
        /<button type="button" aria-expanded="(\w+)" aria-controls="([^"]+)"[^>]*>(.*?)<\/button>/g,
      ),
    ].map(([, expanded, controls, content]) => ({
      expanded,
      controls,
      name: (content ?? "")
        .replace(/<span aria-hidden="true">.*?<\/span>/g, "")
        .replace(/<[^>]+>/g, ""),
    }));

  it("fait du libellé de chaque sens un bouton fermé, distinct de l'étoile", () => {
    const html = markup(null);
    const buttons = disclosures(html);
    expect(buttons.map(({ name }) => name)).toEqual(
      expect.arrayContaining(["Vers Georges Braque ou Technopôle", "Vers Boulingrin"]),
    );
    expect(buttons.every(({ expanded }) => expanded === "false")).toBe(true);
    expect(new Set(buttons.map(({ controls }) => controls)).size).toBe(buttons.length);
    expect(html).toContain(">étoile tcar-90/0</button>");
    expect(html).not.toContain("<canvas");
  });

  it("ouvre la carte du seul sens désigné, sous sa rangée, dans la région que le bouton contrôle", () => {
    const html = markup({ lineId: "tcar-90", direction: 1 });
    const open = disclosures(html).filter(({ expanded }) => expanded === "true");
    expect(open.map(({ name }) => name)).toEqual(["Vers Boulingrin"]);
    expect(html.match(/<canvas/g)).toHaveLength(1);
    expect(html).toMatch(
      new RegExp(
        `<div id="${open[0]?.controls}"[^>]*><canvas data-map="tcar-90/1"></canvas></div></li>`,
      ),
    );
  });

  it("passe à la carte les passages théoriques du sens ouvert, avec leur attente", () => {
    const html = renderToStaticMarkup(
      <StopBoardView
        board={board}
        now={now}
        view="line"
        realtime="pending"
        onViewChange={() => {}}
        directionMap={{
          open: { lineId: "tcar-90", direction: 1 },
          onToggle: () => {},
          render: (_line, _row, departures) => (
            <canvas
              data-departures={departures
                .map(
                  ({ scheduledAt, wait, kind }) => `${scheduledAt.toISOString()} ${wait} ${kind}`,
                )
                .join(";")}
            />
          ),
        }}
      />,
    );
    expect(html).toContain(
      'data-departures="2026-12-11T07:00:00.000Z &lt; 1 min theoretical;2026-12-11T07:03:00.000Z 3 min theoretical;2026-12-11T07:07:00.000Z 7 min theoretical"',
    );
  });

  it("n'ouvre aucune carte quand le sens ouvert n'est plus dans la liste", () => {
    const html = markup({ lineId: "tcar-90", direction: null });
    expect(disclosures(html).every(({ expanded }) => expanded === "false")).toBe(true);
    expect(html).not.toContain("<canvas");
  });
});

describe("isShown", () => {
  const board = createStopBoard(input(theatre))(new Date("2026-12-11T07:00:00Z"));

  it("reconnaît un sens présent dans la liste", () => {
    expect(isShown(board, { lineId: "tcar-90", direction: 1 })).toBe(true);
  });

  it("oublie un sens qui a quitté la liste, pour qu'il ne rouvre pas sa carte à son retour", () => {
    expect(isShown(board, { lineId: "tcar-90", direction: null })).toBe(false);
    expect(isShown(board, { lineId: "tcar-inconnue", direction: 0 })).toBe(false);
  });
});

describe("toggleDirection", () => {
  const metroToBoulingrin: DirectionKey = { lineId: "tcar-90", direction: 1 };

  it("ouvre un sens, puis le referme au second appui", () => {
    const opened = toggleDirection(null, metroToBoulingrin);
    expect(opened).toEqual(metroToBoulingrin);
    expect(toggleDirection(opened, { lineId: "tcar-90", direction: 1 })).toBeNull();
  });

  it("referme le sens ouvert en en ouvrant un autre", () => {
    expect(toggleDirection(metroToBoulingrin, { lineId: "tcar-90", direction: 0 })).toEqual({
      lineId: "tcar-90",
      direction: 0,
    });
    expect(toggleDirection(metroToBoulingrin, { lineId: "tcar-91", direction: 1 })).toEqual({
      lineId: "tcar-91",
      direction: 1,
    });
  });
});

describe("StopBoardView avec le temps réel", () => {
  // Théâtre des Arts le 8 décembre 2026 à 18:12:03, réponse réelle de la fonction temps réel.
  const realtime = realtimeFixture.realtime as StopRealtime;
  const now = new Date(realtime.generated_at * 1000);
  const departures = realtimeFixture.departures as unknown as StopDepartures;
  const boardAt = createStopBoard({
    departures,
    serviceDates: realtimeFixture.serviceDates as ServiceDates,
    lines: realtimeFixture.lines as Line[],
  });
  const board = boardAt(now, createPredictions(realtime, departures));

  it("distingue les passages temps réel et leur retard dans la vue « Par ligne »", () => {
    const text = renderBoard(board, now, "line", "live");
    expect(text).toContain(
      "Vers Georges Braque ou Technopôle 1 min Temps réel +2 min de retard Georges Braque",
    );
    expect(text).toContain("Vers CHU Charles Nicolle 4 min Temps réel 8 min 12 min");
  });

  it("barre un passage supprimé et le dit, dans les deux vues", () => {
    const predict = createPredictions(realtime, departures);
    const cancelled = boardAt(now, (departure) =>
      departure.tripId === "TCAR:2272" ? { cancelled: true } : predict(departure),
    );

    expect(renderBoard(cancelled, now, "line", "live")).toContain(
      "Georges Braque 2 min supprimé Technopôle",
    );
    expect(renderBoard(cancelled, now, "hour", "live")).toContain(
      "Ligne Métro Technopôle 2 min supprimé",
    );
  });

  it("passe à la carte d'un sens ses passages, avec les attentes lues dans la rangée", () => {
    const predict = createPredictions(realtime, departures);
    const cancelled = boardAt(now, (departure) =>
      departure.tripId === "TCAR:2272" ? { cancelled: true } : predict(departure),
    );
    const html = renderToStaticMarkup(
      <StopBoardView
        board={cancelled}
        now={now}
        view="line"
        realtime="live"
        onViewChange={() => {}}
        directionMap={{
          open: { lineId: "tcar-90", direction: 0 },
          onToggle: () => {},
          render: (_line, _row, listed) => (
            <canvas
              data-departures={listed
                .map(({ tripId, wait, kind }) => `${tripId} ${wait} ${kind}`)
                .join(";")}
            />
          ),
        }}
      />,
    );
    const row = html.match(/aria-expanded="true".*?<\/li><\/ol>/)?.[0] ?? "";
    const shownWaits = [
      ...row.matchAll(/<li[^>]*>(?:<span[^>]*>)*(?:<s>)?(?:<svg.*?<\/svg>)?([^<]+)/g),
    ].map(([, wait]) => (wait ?? "").replaceAll("&lt;", "<"));
    const listed = (html.match(/data-departures="([^"]*)"/)?.[1] ?? "")
      .replaceAll("&lt;", "<")
      .split(";");

    expect(listed.map((entry) => entry.split(" ").slice(1, -1).join(" "))).toEqual(shownWaits);
    expect(listed).toEqual([
      "TCAR:2756 1 min realtime",
      "TCAR:2272 2 min cancelled",
      "TCAR:2725 9 min realtime",
    ]);
  });

  it("passe l'heure prévue à la vue « Par heure »", () => {
    const text = renderBoard(board, now, "hour", "live");
    expect(text).toContain("Ligne Métro Boulingrin < 1 min Temps réel +1 min de retard");
  });

  it.each([
    ["pending", "Horaires théoriques."],
    ["live", "Temps réel. Les horaires sans icône sont théoriques."],
    ["partial", "Temps réel partiel. Les horaires sans icône sont théoriques."],
    ["unavailable", "Temps réel indisponible pour le moment. Horaires théoriques."],
  ] as const)("annonce l'état « %s » du temps réel dans les deux vues", (status, notice) => {
    expect(renderBoard(board, now, "line", status)).toContain(notice);
    expect(renderBoard(board, now, "hour", status)).toContain(notice);
  });

  it.each(["line", "hour"] as const)(
    "ne place aucun passage dans une zone live en vue « %s » : un rafraîchissement ne relit rien",
    (view) => {
      const markup = (at: Date) =>
        renderToStaticMarkup(
          <StopBoardView
            board={boardAt(at, createPredictions(realtime, departures))}
            now={at}
            view={view}
            realtime="live"
            onViewChange={() => {}}
          />,
        );
      const liveRegions = (html: string) =>
        html.match(
          /<[^>]+(role="(status|alert|log)"|aria-live="(polite|assertive)")[^>]*>.*?<\/p>/g,
        );
      const before = markup(now);
      const after = markup(new Date(now.getTime() + 30_000));

      expect(liveRegions(before)).toHaveLength(1);
      expect(liveRegions(before)?.[0]).not.toMatch(/\d+ min/);
      expect(liveRegions(after)).toEqual(liveRegions(before));
      expect(after).not.toBe(before);
    },
  );
});
