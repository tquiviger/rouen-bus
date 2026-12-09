import { describe, expect, it } from "vitest";
import {
  checkFeed,
  type FeedMinimums,
  type FeedSummary,
  feedReport,
  warningLines,
} from "./feed-checks.ts";

const MINIMUMS: FeedMinimums = { lines: 10, stopAreas: 100, trips: 1_000, stopTimes: 10_000 };

const HEALTHY: FeedSummary = {
  lines: 11,
  stopAreas: 120,
  trips: 1_500,
  stopTimes: 20_000,
  feedStart: "20261202",
  feedEnd: "20270829",
  serviceDates: ["20261208", "20261209", "20261231"],
  tripsWithoutService: 0,
};

const failures = (summary: FeedSummary, today: string) =>
  checkFeed(summary, today, MINIMUMS).failures;
const warnings = (summary: FeedSummary, today: string) =>
  checkFeed(summary, today, MINIMUMS).warnings;

describe("checkFeed", () => {
  it("accepte un flux complet, valide et en service, sans avertissement", () => {
    expect(checkFeed(HEALTHY, "20261208", MINIMUMS)).toEqual({ failures: [], warnings: [] });
  });

  it("rejette chaque volume sous son minimum, avec le compte et le seuil", () => {
    const truncated = { ...HEALTHY, lines: 9, stopAreas: 99, trips: 999, stopTimes: 9_999 };

    expect(failures(truncated, "20261208")).toEqual([
      "9 lignes, minimum 10",
      "99 zones d'arrêt, minimum 100",
      "999 trajets, minimum 1000",
      "9999 horaires, minimum 10000",
    ]);
  });

  it("accepte un volume égal à son minimum", () => {
    expect(failures({ ...HEALTHY, ...MINIMUMS }, "20261208")).toEqual([]);
  });

  it("rejette un flux dont la période de validité est finie", () => {
    const feed = { ...HEALTHY, feedEnd: "20261210" };

    expect(failures(feed, "20261211")).toContain("la période de validité a pris fin le 10/12/2026");
    expect(failures({ ...feed, serviceDates: ["20261210"] }, "20261210")).toEqual([]);
  });

  it("accepte un flux publié avant le début de sa période de validité", () => {
    expect(failures({ ...HEALTHY, feedStart: "20261209" }, "20261208")).toEqual([]);
  });

  it("prend la dernière date de service pour fin de validité quand feed_info ne la donne pas", () => {
    const feed = { ...HEALTHY, feedEnd: null, serviceDates: ["20261208", "20261210"] };

    expect(failures(feed, "20261211")).toContain("la période de validité a pris fin le 10/12/2026");
  });

  it("rejette un flux sans aucune date de service, sans calendar ni calendar_dates", () => {
    expect(failures({ ...HEALTHY, serviceDates: [] }, "20261208")).toEqual([
      "aucun trajet ne circule du 08/12/2026 au 14/12/2026",
    ]);
  });

  it("compte les trajets sans date de service quand aucun ne circule dans les 7 jours", () => {
    const feed = { ...HEALTHY, serviceDates: [], tripsWithoutService: 1_200 };

    expect(failures(feed, "20261208")).toEqual([
      "aucun trajet ne circule du 08/12/2026 au 14/12/2026 ; 1200 trajets sur 1500 n'ont aucune date de service, calendrier peut-être tronqué",
    ]);
  });

  it("rejette un flux sans trajet dans les 7 jours, tolère un jour sans service", () => {
    const check = (serviceDates: string[]) => failures({ ...HEALTHY, serviceDates }, "20270501");

    expect(check(["20270430", "20270508"])).toEqual([
      "aucun trajet ne circule du 01/05/2027 au 07/05/2027",
    ]);
    expect(check(["20270430", "20270507", "20270601"])).toEqual([]);
  });

  it("avertit quand le dernier trajet ou la fin de validité tombe dans moins de 7 jours", () => {
    const feed = { ...HEALTHY, feedEnd: "20261214", serviceDates: ["20261208", "20261213"] };

    expect(warnings(feed, "20261208")).toEqual([
      "la période de validité finit le 14/12/2026, dans moins de 7 jours",
      "le dernier trajet circule le 13/12/2026, dans moins de 7 jours",
    ]);
    expect(warnings({ ...feed, feedEnd: "20261215" }, "20261208")).toEqual([
      "le dernier trajet circule le 13/12/2026, dans moins de 7 jours",
    ]);
  });
});

describe("feedReport", () => {
  it("donne les volumes, la période de validité et les dates de service", () => {
    expect(feedReport(HEALTHY)).toEqual([
      "Lignes : 11",
      "Zones d'arrêt : 120",
      "Trajets : 1500",
      "Horaires : 20000",
      "Période de validité : du 02/12/2026 au 29/08/2027 (feed_info.txt)",
      "Dates de service : 3, du 08/12/2026 au 31/12/2026",
    ]);
  });

  it("signale la période déduite des dates de service, ou leur absence", () => {
    expect(feedReport({ ...HEALTHY, feedStart: null, feedEnd: null })).toContain(
      "Période de validité : du 08/12/2026 au 31/12/2026 (déduite des dates de service)",
    );
    expect(feedReport({ ...HEALTHY, feedEnd: null })).toContain(
      "Période de validité : du 02/12/2026 au 31/12/2026 (feed_info.txt complété par les dates de service)",
    );
    expect(
      feedReport({ ...HEALTHY, feedStart: null, feedEnd: null, serviceDates: [] }).slice(4),
    ).toEqual(["Période de validité : inconnue", "Dates de service : aucune"]);
  });
});

describe("warningLines", () => {
  it("préfixe les avertissements, en annotations sous GitHub Actions", () => {
    const list = ["le dernier trajet circule le 13/12/2026, dans moins de 7 jours"];

    expect(warningLines(list, false)).toEqual([
      "Avertissement : le dernier trajet circule le 13/12/2026, dans moins de 7 jours",
    ]);
    expect(warningLines(list, true)).toEqual([
      "::warning::le dernier trajet circule le 13/12/2026, dans moins de 7 jours",
    ]);
  });
});
