import { uniqueKeys } from "@/lib/excel/cells";
import { inferValue } from "@/lib/values";

export interface CsvToJsonOptions {
  /** Use the first row as object keys; otherwise every row becomes an array. */
  hasHeader: boolean;
  /** Turn plain numbers and true/false into JSON numbers and booleans. */
  inferTypes: boolean;
  /** Turn dotted column names (address.city) into nested objects. */
  nest: boolean;
  format: "array" | "lines";
  pretty: boolean;
}

function setOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  // defineProperty instead of assignment, so a column named "__proto__" stays an ordinary key.
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

/**
 * For each key, the path to write it at: split on dots when nesting is possible, or the key alone.
 * A key is kept flat when it is also the prefix of another key ("a" and "a.b") or has an empty
 * segment ("a..b"), so no value can overwrite another.
 */
export function nestingPaths(keys: string[]): string[][] {
  const keySet = new Set(keys);
  const prefixes = new Set<string>();
  for (const key of keys) {
    const parts = key.split(".");
    for (let i = 1; i < parts.length; i += 1) prefixes.add(parts.slice(0, i).join("."));
  }
  return keys.map((key) => {
    const parts = key.split(".");
    const clash =
      parts.length < 2 ||
      parts.includes("") ||
      prefixes.has(key) ||
      parts.slice(1).some((_, i) => keySet.has(parts.slice(0, i + 1).join(".")));
    return clash ? [key] : parts;
  });
}

export function buildRecord(paths: string[][], values: unknown[]): Record<string, unknown> {
  const record: Record<string, unknown> = {};
  paths.forEach((path, i) => {
    let target = record;
    for (const part of path.slice(0, -1)) {
      let next = Object.prototype.hasOwnProperty.call(target, part) ? target[part] : undefined;
      if (next === undefined) {
        next = {};
        setOwn(target, part, next);
      }
      target = next as Record<string, unknown>;
    }
    setOwn(target, path[path.length - 1]!, values[i]);
  });
  return record;
}

/**
 * Streams CSV rows into JSON text. Call `push` with parsed rows chunk by chunk, concatenating the
 * returned strings, then append `finish()`.
 */
export class CsvJsonWriter {
  private header: string[] | null = null;
  private keys: string[] = [];
  private paths: string[][] = [];
  private written = 0;

  constructor(private readonly options: CsvToJsonOptions) {}

  get rowCount(): number {
    return this.written;
  }

  get columns(): string[] {
    return this.keys;
  }

  start(): string {
    return this.options.format === "array" ? "[" : "";
  }

  push(rows: string[][]): string {
    let out = "";
    for (const row of rows) {
      if (this.options.hasHeader && this.header === null) {
        this.header = row;
        this.setKeys(row);
        continue;
      }
      if (row.length > this.keys.length) this.widen(row.length);
      const values = row.map((cell) => (this.options.inferTypes ? inferValue(cell) : cell));
      const item = this.options.hasHeader
        ? buildRecord(
            this.paths,
            this.keys.map((_, i) => values[i] ?? ""),
          )
        : values;
      out += this.serialize(item);
      this.written += 1;
    }
    return out;
  }

  finish(): string {
    if (this.options.format === "lines") return "";
    return this.options.pretty && this.written > 0 ? "\n]\n" : "]\n";
  }

  private setKeys(header: string[]): void {
    this.keys = uniqueKeys(header);
    this.paths = this.options.nest ? nestingPaths(this.keys) : this.keys.map((key) => [key]);
  }

  /** Rows longer than the header get generated keys (column4, ...) instead of losing cells. */
  private widen(width: number): void {
    const header = this.header ?? [];
    this.setKeys([...header, ...new Array<string>(width - header.length).fill("")]);
  }

  private serialize(item: unknown): string {
    if (this.options.format === "lines") return `${JSON.stringify(item)}\n`;
    const separator = this.written === 0 ? "" : ",";
    if (!this.options.pretty) return separator + JSON.stringify(item);
    return `${separator}\n${JSON.stringify(item, null, 2).replace(/^/gm, "  ")}`;
  }
}
