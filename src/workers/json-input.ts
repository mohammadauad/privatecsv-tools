import { describeJsonError } from "@/lib/json/tools";
import { extractRecords, parseJsonInput, recordsToTable, type Table } from "@/lib/json/flatten";

export interface JsonTable extends Table {
  /** Property the records were found under (e.g. "data"), or null for a top-level array. */
  recordsPath: string | null;
}

export async function readJsonTable(file: File): Promise<JsonTable> {
  let json: unknown;
  const text = await file.text();
  try {
    json = parseJsonInput(text);
  } catch (error) {
    // Same clean-up as parseJsonInput, so the line and column match what was parsed.
    const parsed = text.replace(/^\uFEFF/, "").trim();
    throw new Error(
      `This file is not valid JSON or JSON Lines: ${describeJsonError(parsed, error)}. Fix that spot and try again.`,
    );
  }
  const { records, path } = extractRecords(json);
  return { ...recordsToTable(records), recordsPath: path };
}
