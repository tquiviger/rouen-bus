import { createReadStream } from "node:fs";
import { access } from "node:fs/promises";
import { join } from "node:path";
import { type CsvRecord, type GtfsRows, type GtfsTable, toGtfsRow } from "@rouen-bus/core";
import { parse } from "csv-parse";

interface ParsedLine {
  record: CsvRecord;
  info: { lines: number };
}

/** Tables que la spécification permet d'omettre, l'une pouvant remplacer l'autre. */
const OPTIONAL_TABLES: ReadonlySet<GtfsTable> = new Set(["calendar", "calendar_dates"]);

/**
 * Lit un fichier GTFS ligne à ligne, sans le charger en mémoire, et renvoie des lignes typées.
 * Une table facultative absente ne renvoie aucune ligne.
 */
export async function* readTable<T extends GtfsTable>(
  dir: string,
  table: T,
): AsyncGenerator<GtfsRows[T]> {
  const convert = toGtfsRow[table] as (record: CsvRecord) => GtfsRows[T];
  const path = join(dir, `${table}.txt`);
  // Vérifié avant lecture : pipe() ne propage pas l'erreur d'ouverture et la lecture resterait bloquée.
  try {
    await access(path);
  } catch (error) {
    if (OPTIONAL_TABLES.has(table)) return;
    throw new Error(`${table}.txt introuvable dans ${dir}`, { cause: error });
  }
  const lines = createReadStream(path).pipe(
    parse({ bom: true, columns: true, skip_empty_lines: true, info: true }),
  );
  for await (const { record, info } of lines as AsyncIterable<ParsedLine>) {
    let row: GtfsRows[T];
    try {
      row = convert(record);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`${table}.txt, ligne ${info.lines} : ${reason}`, { cause: error });
    }
    yield row;
  }
}
