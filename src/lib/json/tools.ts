/**
 * Text-level JSON utilities: validate and format, escape and unescape, and a structural diff.
 * Everything works on strings and plain values so it runs the same in the browser and in tests.
 */

// ---------------------------------------------------------------------------------------------
// Parsing with error positions and exact large numbers

export class JsonSyntaxError extends Error {
  constructor(
    message: string,
    readonly line: number | null,
    readonly column: number | null,
  ) {
    super(message);
    this.name = "JsonSyntaxError";
  }
}

type RawJson = { rawJSON: string };
type JsonWithRaw = typeof JSON & {
  rawJSON?: (text: string) => RawJson;
  isRawJSON?: (value: unknown) => boolean;
};
const Json = JSON as JsonWithRaw;

/** True when the engine can keep numbers such as 12345678901234567890 exactly (JSON.rawJSON). */
export const keepsExactNumbers = typeof Json.rawJSON === "function";

export function isRawNumber(value: unknown): value is RawJson {
  return !!value && typeof value === "object" && !!Json.isRawJSON?.(value);
}

/** Line and column (1-based) of a character offset. */
export function lineColumn(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let start = 0;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      start = i + 1;
    }
  }
  return { line, column: offset - start + 1 };
}

/** "Unexpected token ... (line 4, column 1)" for a JSON.parse failure on `text`. */
export function describeJsonError(text: string, error: unknown): string {
  return syntaxError(text, error)
    .message.replace(/^Invalid JSON: /, "")
    .replace(/\.$/, "");
}

function syntaxError(text: string, error: unknown): JsonSyntaxError {
  const raw = error instanceof Error ? error.message : String(error);
  let line: number | null = null;
  let column: number | null = null;
  const lc = /line (\d+) column (\d+)/i.exec(raw);
  const position = /position (\d+)/i.exec(raw);
  if (lc) {
    line = Number(lc[1]);
    column = Number(lc[2]);
  } else if (position) {
    ({ line, column } = lineColumn(text, Number(position[1])));
  } else if (/unexpected end/i.test(raw)) {
    ({ line, column } = lineColumn(text, text.length));
  }
  // Engines word errors differently; keep the part before the position details.
  const reason = raw
    .replace(/^JSON\.parse:\s*/i, "")
    .replace(/\s*(in JSON )?at (line \d+ column \d+|position \d+).*$/i, "")
    .replace(/\s*of the JSON data$/i, "")
    .trim();
  const where = line !== null ? ` (line ${line}, column ${column})` : "";
  return new JsonSyntaxError(`Invalid JSON: ${reason || "syntax error"}${where}.`, line, column);
}

/**
 * Parses JSON; numbers that a double cannot hold exactly (long IDs, 1.10, 1e400) keep their
 * original text where the browser supports JSON.rawJSON.
 */
export function parseJson(text: string, exactNumbers = true): unknown {
  const source = text.replace(/^﻿/, "");
  if (source.trim() === "") throw new JsonSyntaxError("The JSON is empty.", null, null);
  try {
    if (!exactNumbers || !keepsExactNumbers) return JSON.parse(source);
    return JSON.parse(source, function (this: unknown, _key, value, context?: { source?: string }) {
      if (typeof value === "number" && context?.source && String(value) !== context.source) {
        return Json.rawJSON!(context.source);
      }
      return value;
    } as (this: unknown, key: string, value: unknown) => unknown);
  } catch (error) {
    throw syntaxError(source, error);
  }
}

// ---------------------------------------------------------------------------------------------
// Formatting

export type Indent = 2 | 4 | "tab";

export interface FormatOptions {
  /** null = minify on one line. */
  indent: Indent | null;
  sortKeys: boolean;
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === "object" && !isRawNumber(value)) {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
      sorted[key] = sortValue((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

export function stringifyJson(value: unknown, options: FormatOptions): string {
  const data = options.sortKeys ? sortValue(value) : value;
  const space =
    options.indent === null ? undefined : options.indent === "tab" ? "\t" : options.indent;
  return JSON.stringify(data, null, space) ?? "";
}

export interface FormatResult {
  text: string;
  /** Number of values (objects, arrays, scalars) and maximum depth. */
  stats: { objects: number; arrays: number; values: number; depth: number };
}

function measure(
  value: unknown,
  depth = 1,
  stats = { objects: 0, arrays: 0, values: 0, depth: 0 },
) {
  stats.depth = Math.max(stats.depth, depth);
  if (Array.isArray(value)) {
    stats.arrays++;
    for (const item of value) measure(item, depth + 1, stats);
  } else if (value && typeof value === "object" && !isRawNumber(value)) {
    stats.objects++;
    for (const item of Object.values(value)) measure(item, depth + 1, stats);
  } else {
    stats.values++;
  }
  return stats;
}

/** Validates and reformats JSON. Throws JsonSyntaxError with the line and column when invalid. */
export function formatJson(text: string, options: FormatOptions): FormatResult {
  const value = parseJson(text);
  return { text: stringifyJson(value, options), stats: measure(value) };
}

// ---------------------------------------------------------------------------------------------
// Escape and unescape

export interface EscapeOptions {
  /** Add the surrounding double quotes, giving a complete JSON string literal. */
  quotes: boolean;
  /** Write every non-ASCII character as \uXXXX. */
  asciiOnly: boolean;
}

/** Turns any text into the content of a JSON string: quotes, backslashes, line breaks escaped. */
export function escapeJsonString(text: string, options: EscapeOptions): string {
  let literal = JSON.stringify(text);
  if (options.asciiOnly) {
    literal = literal.replace(
      /[\u007f-￿]/g,
      (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
    );
  }
  return options.quotes ? literal : literal.slice(1, -1);
}

const SIMPLE_ESCAPES: Record<string, string> = {
  n: "\n",
  r: "\r",
  t: "\t",
  b: "\b",
  f: "\f",
  "/": "/",
  "\\": "\\",
  '"': '"',
  "'": "'",
};

/**
 * Decodes JSON-style backslash escapes (\" \\ \n \t \uXXXX, surrogate pairs). Unknown escapes
 * are kept as written. One level only; call again for text escaped twice.
 */
export function decodeEscapes(text: string): { text: string; count: number } {
  let out = "";
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c !== "\\" || i === text.length - 1) {
      out += c;
      continue;
    }
    const next = text[i + 1]!;
    if (next in SIMPLE_ESCAPES) {
      out += SIMPLE_ESCAPES[next];
      i++;
      count++;
    } else if (next === "u" && /^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) {
      out += String.fromCharCode(parseInt(text.slice(i + 2, i + 6), 16));
      i += 5;
      count++;
    } else {
      out += c;
    }
  }
  return { text: out, count };
}

export interface UnescapeOptions {
  /** Keep unescaping while escapes remain (text escaped two or more times). */
  repeat: boolean;
  /** Pretty-print the result when it is itself valid JSON. */
  prettyPrint: boolean;
}

export interface UnescapeResult {
  text: string;
  /** How many levels of escaping were removed. */
  levels: number;
  /** The result parsed as JSON. */
  isJson: boolean;
}

function looksLikeJson(text: string): boolean {
  const trimmed = text.trim();
  if (!/^[[{]/.test(trimmed)) return false;
  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    return false;
  }
}

/** Removes the surrounding quotes of a string literal, if any. */
function stripQuotes(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1);
  }
  return text;
}

export function unescapeJsonString(text: string, options: UnescapeOptions): UnescapeResult {
  let current = stripQuotes(text);
  let levels = 0;
  for (let pass = 0; pass < (options.repeat ? 10 : 1); pass++) {
    const { text: decoded, count } = decodeEscapes(current);
    if (count === 0) break;
    current = stripQuotes(decoded);
    levels++;
    // Stop at the first level that is a JSON document: its own \n and \" belong to its strings.
    if (looksLikeJson(current)) break;
  }
  let isJson = false;
  const trimmed = current.trim();
  if (/^[[{]/.test(trimmed)) {
    try {
      const value = parseJson(trimmed);
      isJson = true;
      if (options.prettyPrint) current = stringifyJson(value, { indent: 2, sortKeys: false });
    } catch {
      isJson = false;
    }
  }
  return { text: current, levels, isJson };
}

// ---------------------------------------------------------------------------------------------
// Diff

export type ChangeKind = "added" | "removed" | "changed" | "type";

export interface JsonDifference {
  /** JSONPath-style location, such as $.items[2].price */
  path: string;
  kind: ChangeKind;
  before?: unknown;
  after?: unknown;
}

export interface DiffOptions {
  /** Compare arrays as unordered lists: [1, 2] equals [2, 1]. */
  ignoreArrayOrder: boolean;
  /** "Ana" equals "ana". */
  ignoreCase: boolean;
  /** Leading and trailing spaces in strings are ignored. */
  ignoreWhitespace: boolean;
  /** 1 equals "1" and true equals "true". */
  looseTypes: boolean;
}

export const defaultDiffOptions: DiffOptions = {
  ignoreArrayOrder: false,
  ignoreCase: false,
  ignoreWhitespace: false,
  looseTypes: false,
};

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export function childPath(parent: string, key: string | number): string {
  if (typeof key === "number") return `${parent}[${key}]`;
  return IDENTIFIER.test(key) ? `${parent}.${key}` : `${parent}[${JSON.stringify(key)}]`;
}

type Kind = "null" | "array" | "object" | "string" | "number" | "boolean";

function kindOf(value: unknown): Kind {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (isRawNumber(value)) return "number";
  const type = typeof value;
  return type === "object" ? "object" : (type as Kind);
}

/** Scalar as a comparable string, after the options are applied. */
function scalarKey(value: unknown, options: DiffOptions): string {
  const kind = kindOf(value);
  let text: string;
  if (isRawNumber(value)) text = value.rawJSON;
  else if (kind === "string") text = value as string;
  else text = String(value);
  if (kind === "number" && !/^-?\d+$/.test(text)) {
    // 1.0 and 1 are the same number; integers keep their exact digits.
    const n = Number(text);
    if (Number.isFinite(n)) text = String(n);
  }
  if (kind === "string") {
    if (options.ignoreWhitespace) text = text.trim();
    if (options.ignoreCase) text = text.toLowerCase();
  }
  const typeTag = options.looseTypes && kind !== "null" ? "s" : kind;
  return `${typeTag}:${text}`;
}

/** Order-independent signature of any value, used to match array items. */
function signature(value: unknown, options: DiffOptions): string {
  const kind = kindOf(value);
  if (kind === "array") {
    const items = (value as unknown[]).map((item) => signature(item, options));
    if (options.ignoreArrayOrder) items.sort();
    return `[${items.join(",")}]`;
  }
  if (kind === "object") {
    const entries = Object.keys(value as object)
      .sort()
      .map(
        (key) =>
          `${JSON.stringify(key)}:${signature((value as Record<string, unknown>)[key], options)}`,
      );
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(scalarKey(value, options));
}

function diffValues(
  a: unknown,
  b: unknown,
  path: string,
  options: DiffOptions,
  out: JsonDifference[],
): void {
  const kindA = kindOf(a);
  const kindB = kindOf(b);
  if (kindA === "object" && kindB === "object") {
    const objA = a as Record<string, unknown>;
    const objB = b as Record<string, unknown>;
    for (const key of Object.keys(objA)) {
      if (!Object.prototype.hasOwnProperty.call(objB, key)) {
        out.push({ path: childPath(path, key), kind: "removed", before: objA[key] });
      } else {
        diffValues(objA[key], objB[key], childPath(path, key), options, out);
      }
    }
    for (const key of Object.keys(objB)) {
      if (!Object.prototype.hasOwnProperty.call(objA, key)) {
        out.push({ path: childPath(path, key), kind: "added", after: objB[key] });
      }
    }
    return;
  }
  if (kindA === "array" && kindB === "array") {
    const arrA = a as unknown[];
    const arrB = b as unknown[];
    if (options.ignoreArrayOrder) {
      diffUnordered(arrA, arrB, path, options, out);
      return;
    }
    const shared = Math.min(arrA.length, arrB.length);
    for (let i = 0; i < shared; i++) diffValues(arrA[i], arrB[i], childPath(path, i), options, out);
    for (let i = shared; i < arrA.length; i++) {
      out.push({ path: childPath(path, i), kind: "removed", before: arrA[i] });
    }
    for (let i = shared; i < arrB.length; i++) {
      out.push({ path: childPath(path, i), kind: "added", after: arrB[i] });
    }
    return;
  }
  const containerA = kindA === "array" || kindA === "object";
  const containerB = kindB === "array" || kindB === "object";
  if (containerA || containerB) {
    if (kindA !== kindB) out.push({ path, kind: "type", before: a, after: b });
    return;
  }
  if (scalarKey(a, options) === scalarKey(b, options)) return;
  const sameType = kindA === kindB || options.looseTypes;
  out.push({ path, kind: sameType ? "changed" : "type", before: a, after: b });
}

/** Matches equal items first, then pairs what is left by position. */
function diffUnordered(
  a: unknown[],
  b: unknown[],
  path: string,
  options: DiffOptions,
  out: JsonDifference[],
): void {
  const pool = new Map<string, number[]>();
  b.forEach((item, index) => {
    const key = signature(item, options);
    pool.set(key, [...(pool.get(key) ?? []), index]);
  });
  const leftA: number[] = [];
  for (let i = 0; i < a.length; i++) {
    const matches = pool.get(signature(a[i], options));
    if (matches && matches.length > 0) matches.shift();
    else leftA.push(i);
  }
  const leftB = [...pool.values()].flat().sort((x, y) => x - y);
  const shared = Math.min(leftA.length, leftB.length);
  for (let k = 0; k < shared; k++) {
    // Pair leftovers only when they are both objects (an edited record); otherwise report them.
    const i = leftA[k]!;
    const j = leftB[k]!;
    if (kindOf(a[i]) === "object" && kindOf(b[j]) === "object") {
      diffValues(a[i], b[j], childPath(path, j), options, out);
    } else {
      out.push({ path: childPath(path, i), kind: "removed", before: a[i] });
      out.push({ path: childPath(path, j), kind: "added", after: b[j] });
    }
  }
  for (const i of leftA.slice(shared))
    out.push({ path: childPath(path, i), kind: "removed", before: a[i] });
  for (const j of leftB.slice(shared))
    out.push({ path: childPath(path, j), kind: "added", after: b[j] });
}

export function diffJson(
  a: unknown,
  b: unknown,
  options: DiffOptions = defaultDiffOptions,
): JsonDifference[] {
  const out: JsonDifference[] = [];
  diffValues(a, b, "$", options, out);
  return out;
}

/** Short JSON text of a value for tables and reports. */
export function previewValue(value: unknown, max = 200): string {
  if (value === undefined) return "";
  const text = JSON.stringify(value) ?? "";
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export const CHANGE_LABELS: Record<ChangeKind, string> = {
  added: "Added",
  removed: "Removed",
  changed: "Changed",
  type: "Type changed",
};

/** Rows for a CSV report: path, change, value in A, value in B. */
export function diffRows(differences: JsonDifference[]): string[][] {
  return [
    ["path", "change", "value_a", "value_b"],
    ...differences.map((d) => [
      d.path,
      CHANGE_LABELS[d.kind].toLowerCase(),
      previewValue(d.before, 32_000),
      previewValue(d.after, 32_000),
    ]),
  ];
}
