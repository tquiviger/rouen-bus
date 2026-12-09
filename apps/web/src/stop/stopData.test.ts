import { describe, expect, it, vi } from "vitest";
import { loadStopData, StopNotFoundError } from "./stopData.ts";

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const missing = () => new Response("", { status: 404 });
const departures = { stopAreaId: "tcar-st-tarts", services: [], groups: [] };

function fakeFetch(routes: Record<string, () => Response>) {
  return vi.fn(async (url: string) => (routes[url] ?? missing)());
}

describe("loadStopData", () => {
  it("charge les départs de l'arrêt et les dates des services", async () => {
    const fetchData = fakeFetch({
      "/data/departures/tcar-st-tarts.json": () => json(departures),
      "/data/service-dates.json": () => json({ S: ["20261211"] }),
    });
    await expect(loadStopData("tcar-st-tarts", fetchData)).resolves.toEqual({
      departures,
      serviceDates: { S: ["20261211"] },
    });
  });

  it("signale un arrêt introuvable quand son fichier de départs manque", async () => {
    const fetchData = fakeFetch({ "/data/service-dates.json": () => json({}) });
    await expect(loadStopData("tcar-inconnu", fetchData)).rejects.toBeInstanceOf(StopNotFoundError);
  });

  it("traite l'absence des dates des services comme une erreur à réessayer", async () => {
    const fetchData = fakeFetch({
      "/data/departures/tcar-st-tarts.json": () => json(departures),
    });
    const error = await loadStopData("tcar-st-tarts", fetchData).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(StopNotFoundError);
  });

  it("relit les dates des services à chaque chargement, après un rafraîchissement des données", async () => {
    let version = "20261211";
    const fetchData = fakeFetch({
      "/data/departures/tcar-st-tarts.json": () => json(departures),
      "/data/service-dates.json": () => json({ S: [version] }),
    });
    await loadStopData("tcar-st-tarts", fetchData);
    version = "20261212";
    const second = await loadStopData("tcar-st-tarts", fetchData);
    expect(second.serviceDates).toEqual({ S: ["20261212"] });
  });
});
