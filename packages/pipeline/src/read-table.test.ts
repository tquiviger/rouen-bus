import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readTable } from "./read-table.ts";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "gtfs-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function collect<T>(rows: AsyncIterable<T>): Promise<T[]> {
  const result: T[] = [];
  for await (const row of rows) {
    result.push(row);
  }
  return result;
}

describe("readTable", () => {
  it("lit un fichier qui commence par un BOM et contient des champs entre guillemets", async () => {
    await writeFile(
      join(dir, "routes.txt"),
      "﻿route_id,agency_id,route_short_name,route_long_name,route_desc,route_type,route_url,route_color,route_text_color\n" +
        'TCAR:01,TCAR,"F1","Plaine de la Ronce <> Stade Diochon","",3,,E6007E,ffffff\n' +
        'TAE:F9,TAE,"F9","Théâtre des Arts ROUEN, Champ de Foire ELBEUF","",3,,248BCB,FFFFFF\n',
    );

    const routes = await collect(readTable(dir, "routes"));

    expect(routes.map((route) => route.routeId)).toEqual(["TCAR:01", "TAE:F9"]);
    expect(routes[1]?.longName).toBe("Théâtre des Arts ROUEN, Champ de Foire ELBEUF");
    expect(routes[0]?.textColor).toBe("#FFFFFF");
  });

  it("indique le fichier et la ligne d'une valeur invalide", async () => {
    await writeFile(
      join(dir, "stop_times.txt"),
      "trip_id,arrival_time,departure_time,stop_id,stop_sequence\n" +
        "TCAR:1,14:27:00,14:27:00,TCAR:A,1\n" +
        "TCAR:1,14:60:00,14:60:00,TCAR:B,2\n",
    );

    await expect(collect(readTable(dir, "stop_times"))).rejects.toThrow(
      "stop_times.txt, ligne 3 : Horaire GTFS invalide",
    );
  });

  it("renvoie une table vide pour un fichier facultatif absent", async () => {
    expect(await collect(readTable(dir, "calendar"))).toEqual([]);
    expect(await collect(readTable(dir, "calendar_dates"))).toEqual([]);
    expect(await collect(readTable(dir, "feed_info"))).toEqual([]);
    expect(await collect(readTable(dir, "shapes"))).toEqual([]);
  });

  it("échoue pour un fichier obligatoire absent", async () => {
    await expect(collect(readTable(dir, "trips"))).rejects.toThrow("trips.txt");
  });

  it("échoue quand une table n'est pas lisible, même facultative", async () => {
    await mkdir(join(dir, "trips.txt"));
    await mkdir(join(dir, "calendar.txt"));

    await expect(collect(readTable(dir, "trips"))).rejects.toThrow("EISDIR");
    await expect(collect(readTable(dir, "calendar"))).rejects.toThrow("EISDIR");
  });

  it("ignore les lignes vides", async () => {
    await writeFile(
      join(dir, "calendar_dates.txt"),
      "service_id,date,exception_type\nREGEN_8,20261208,1\n\n",
    );

    const dates = await collect(readTable(dir, "calendar_dates"));

    expect(dates).toEqual([{ serviceId: "REGEN_8", date: "20261208", exceptionType: 1 }]);
  });
});
