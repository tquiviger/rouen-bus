import { createReadStream } from "node:fs";
import { access } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream";
import { type CsvRecord, type GtfsRows, type GtfsTable, toGtfsRow } from "@rouen-bus/core";
import { parse } from "csv-parse";

interface ParsedLine {
  record: CsvRecord;
  info: { lines: number };
}

/**
 * Tables que la spécification permet d'omettre : calendar et calendar_dates, l'une pouvant
 * remplacer l'autre, feed_info et shapes. Les contrôles du flux rejettent un flux sans aucun
 * service.
 */
const OPTIONAL_TABLES: ReadonlySet<GtfsTable> = new Set([
  "calendar",
  "calendar_dates",
  "feed_info",
  "shapes",
]);

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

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
  try {
    await access(path);
  } catch (error) {
    if (!isMissingFile(error)) throw error;
    if (OPTIONAL_TABLES.has(table)) return;
    throw new Error(`${table}.txt introuvable dans ${dir}`, { cause: error });
  }
  const lines = parse({ bom: true, columns: true, skip_empty_lines: true, info: true });
  // pipeline, pas pipe : une erreur de lecture (EISDIR, EACCES) doit faire échouer l'itération.
  pipeline(createReadStream(path), lines, () => {});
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
