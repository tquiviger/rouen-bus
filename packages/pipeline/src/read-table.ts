import { createReadStream } from "node:fs";
import { join } from "node:path";
import { type CsvRecord, type GtfsRows, type GtfsTable, toGtfsRow } from "@rouen-bus/core";
import { parse } from "csv-parse";

interface ParsedLine {
  record: CsvRecord;
  info: { lines: number };
}

/** Lit un fichier GTFS ligne à ligne, sans le charger en mémoire, et renvoie des lignes typées. */
export async function* readTable<T extends GtfsTable>(
  dir: string,
  table: T,
): AsyncGenerator<GtfsRows[T]> {
  const convert = toGtfsRow[table] as (record: CsvRecord) => GtfsRows[T];
  const lines = createReadStream(join(dir, `${table}.txt`)).pipe(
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
