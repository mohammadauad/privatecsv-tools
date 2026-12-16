export type Scalar = string | number | boolean | null;

/** Separator used to join arrays of primitive values into one cell. */
export const ARRAY_SEPARATOR = "; ";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Parses JSON, falling back to JSON Lines (one JSON value per line) when the text is not a single
 * JSON document. Throws the original JSON error if neither format fits.
 */
export function parseJsonInput(text: string): unknown {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  try {
    return JSON.parse(trimmed);
  } catch (error) {
    const lines = trimmed.split(/\r?\n/).filter((line) => line.trim() !== "");
    if (lines.length < 2) throw error;
    try {
      return lines.map((line) => JSON.parse(line) as unknown);
    } catch {
      throw error;
    }
  }
}

/**
 * Finds the list of records in a JSON document: a top-level array, the first array-valued property
 * of a top-level object (e.g. {"data": [...]}), or a single object as a one-record list.
 */
export function extractRecords(json: unknown): { records: unknown[]; path: string | null } {
  if (Array.isArray(json)) return { records: json, path: null };
  if (isPlainObject(json)) {
    for (const [key, value] of Object.entries(json)) {
      if (Array.isArray(value) && value.length > 0) return { records: value, path: key };
    }
    return { records: [json], path: null };
  }
  return { records: [json], path: null };
}

/**
 * Flattens one record into column -> value pairs. Nested objects use dot paths ("address.city"),
 * arrays of primitives are joined, and arrays containing objects are kept as JSON text.
 */
export function flattenRecord(record: unknown): Map<string, Scalar> {
  const out = new Map<string, Scalar>();

  const visit = (value: unknown, path: string) => {
    if (isPlainObject(value)) {
      const entries = Object.entries(value);
      if (entries.length === 0 && path) out.set(path, null);
      for (const [key, child] of entries) visit(child, path ? `${path}.${key}` : key);
    } else if (Array.isArray(value)) {
      const primitive = value.every((v) => v === null || typeof v !== "object");
      out.set(
        path || "value",
        primitive
          ? value.map((v) => (v === null ? "" : String(v))).join(ARRAY_SEPARATOR)
          : JSON.stringify(value),
      );
    } else if (value === null || value === undefined) {
      out.set(path || "value", null);
    } else if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      out.set(path || "value", value);
    } else {
      out.set(path || "value", String(value));
    }
  };

  visit(record, "");
  return out;
}

export interface Table {
  columns: string[];
  rows: Scalar[][];
}

/** Flattens records into a table whose columns are the union of keys, in order of first use. */
export function recordsToTable(records: unknown[]): Table {
  const flat = records.map(flattenRecord);
  const columnSet = new Set<string>();
  for (const record of flat) for (const key of record.keys()) columnSet.add(key);
  const columns = [...columnSet];
  return {
    columns,
    rows: flat.map((record) => columns.map((column) => record.get(column) ?? null)),
  };
}
