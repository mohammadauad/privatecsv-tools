import { extractRecords, parseJsonInput, recordsToTable, type Table } from "@/lib/json/flatten";

export interface JsonTable extends Table {
  /** Property the records were found under (e.g. "data"), or null for a top-level array. */
  recordsPath: string | null;
}

export async function readJsonTable(file: File): Promise<JsonTable> {
  let json: unknown;
  try {
    json = parseJsonInput(await file.text());
  } catch (error) {
    throw new Error(
      `This file is not valid JSON or JSON Lines (${error instanceof Error ? error.message : String(error)}).`,
    );
  }
  const { records, path } = extractRecords(json);
  return { ...recordsToTable(records), recordsPath: path };
}
