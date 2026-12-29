export type Scalar = string | number | boolean | null;

/** Separator used to join arrays of primitive values into one cell. */
export const ARRAY_SEPARATOR = "; ";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Excel keeps 15 significant digits: a longer integer would change without a warning. */
const LONG_INTEGER = /^-?\d{16,}$/;

/** JSON.parse that returns integers longer than 15 digits, usually IDs, as text with every digit. */
function parseJson(text: string): unknown {
  if (!/\d{16}/.test(text)) return JSON.parse(text);
  // `context.source` is missing in browsers from before 2025: the number is then kept as parsed.
  const keepLongIntegers = (_key: string, value: unknown, context?: { source?: string }) =>
    typeof value === "number" && context?.source && LONG_INTEGER.test(context.source)
      ? context.source
      : value;
  return JSON.parse(text, keepLongIntegers);
}

/** The error of a broken JSON Lines file, with the position in the whole file. */
function lineError(error: unknown, lineNumber: number, line: string): SyntaxError {
  const raw = error instanceof Error ? error.message : String(error);
  const position = /position (\d+)/i.exec(raw);
  const column = position
    ? Number(position[1]) + 1
    : Number(/column (\d+)/i.exec(raw)?.[1] ?? line.length + 1);
  const reason = raw.replace(/\s*(in JSON )?at (line \d+ column \d+|position \d+).*$/i, "");
  return new SyntaxError(`${reason} at line ${lineNumber} column ${column}`);
}

/**
 * Parses JSON, falling back to JSON Lines (one JSON value per line) when the text is not a single
 * JSON document. If neither fits, the error names the broken line when the first line is a complete
 * object or array, and is the original JSON error otherwise.
 */
export function parseJsonInput(text: string): unknown {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  try {
    return parseJson(trimmed);
  } catch (error) {
    const lines = trimmed.split(/\r?\n/);
    if (lines.length < 2) throw error;
    const values: unknown[] = [];
    for (const [i, line] of lines.entries()) {
      if (line.trim() === "") continue;
      try {
        values.push(parseJson(line));
      } catch (lineFailure) {
        const isJsonLines = typeof values[0] === "object" && values[0] !== null;
        throw isJsonLines ? lineError(lineFailure, i + 1, line) : error;
      }
    }
    return values;
  }
}

/** Levels searched for the list of records: "response.data.items" is three. */
const MAX_LIST_DEPTH = 4;

/** The shallowest list whose items pass `accept`, looking through nested objects but not lists. */
function findList(
  root: Record<string, unknown>,
  depth: number,
  accept: (item: unknown) => boolean,
): { records: unknown[]; path: string } | null {
  let level: { value: Record<string, unknown>; path: string }[] = [{ value: root, path: "" }];
  for (let i = 0; i < depth && level.length > 0; i++) {
    const next: typeof level = [];
    for (const { value, path } of level) {
      for (const [key, child] of Object.entries(value)) {
        const childPath = path ? `${path}.${key}` : key;
        if (Array.isArray(child) && child.some(accept)) return { records: child, path: childPath };
        if (isPlainObject(child)) next.push({ value: child, path: childPath });
      }
    }
    level = next;
  }
  return null;
}

/** Rows of an object keyed by ID, such as {"u1": {...}, "u2": {...}}; null for any other object. */
function keyedRecords(json: Record<string, unknown>): unknown[] | null {
  const entries = Object.entries(json);
  const first = entries[0]?.[1];
  if (entries.length < 2 || !isPlainObject(first)) return null;
  const keys = Object.keys(first);
  const alike = entries.every(
    ([, value]) =>
      isPlainObject(value) &&
      keys.length > 0 &&
      keys.filter((key) => Object.hasOwn(value, key)).length * 2 >= keys.length,
  );
  if (!alike) return null;
  const taken = entries.some(([, value]) => Object.hasOwn(value as object, "key"));
  return entries.map(([key, value]) => ({
    [taken ? "_key" : "key"]: key,
    ...(value as Record<string, unknown>),
  }));
}

/**
 * Finds the list of records in a JSON document: a top-level array, a list of objects inside the
 * document (e.g. {"data": [...]} or {"response": {"data": [...]}}), an object keyed by ID, a list of
 * lists, or a single object as a one-record list.
 */
export function extractRecords(json: unknown): { records: unknown[]; path: string | null } {
  if (Array.isArray(json)) return { records: json, path: null };
  if (!isPlainObject(json)) return { records: [json], path: null };

  const topList = findList(json, 1, isPlainObject);
  if (topList) return topList;
  const keyed = keyedRecords(json);
  if (keyed) return { records: keyed, path: null };
  const list =
    findList(json, MAX_LIST_DEPTH, isPlainObject) ?? findList(json, MAX_LIST_DEPTH, Array.isArray);
  if (list) return list;

  const [only, ...others] = Object.entries(json);
  if (only && others.length === 0 && Array.isArray(only[1]) && only[1].length > 0) {
    return { records: only[1], path: only[0] };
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

/** One cell from any JSON value: lists are joined, objects are kept as JSON text. */
function toCell(value: unknown): Scalar {
  return isPlainObject(value) ? JSON.stringify(value) : (flattenRecord(value).get("value") ?? null);
}

/** Lists of values become rows; the first one is the header when it holds only distinct names. */
function listsToTable(lists: unknown[][]): Table {
  const [first = [], ...rest] = lists;
  const hasHeader =
    rest.length > 0 &&
    first.every((name) => typeof name === "string" && name.trim() !== "") &&
    new Set(first).size === first.length;
  const width = lists.reduce((max, list) => Math.max(max, list.length), 0);
  const columns = Array.from({ length: width }, (_, i) =>
    hasHeader && i < first.length ? String(first[i]) : `column ${i + 1}`,
  );
  return {
    columns,
    rows: (hasHeader ? rest : lists).map((list) => columns.map((_, i) => toCell(list[i]))),
  };
}

/** Flattens records into a table whose columns are the union of keys, in order of first use. */
export function recordsToTable(records: unknown[]): Table {
  if (records.length > 0 && records.every((record) => Array.isArray(record))) {
    return listsToTable(records);
  }
  const flat = records.map(flattenRecord);
  const columnSet = new Set<string>();
  for (const record of flat) for (const key of record.keys()) columnSet.add(key);
  const columns = [...columnSet];
  return {
    columns,
    rows: flat.map((record) => columns.map((column) => record.get(column) ?? null)),
  };
}
