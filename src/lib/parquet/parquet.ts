/**
 * Apache Parquet <-> CSV with hyparquet (reading) and hyparquet-writer (writing). Only imported by
 * the Parquet workers, so the libraries stay out of the page bundles.
 */
import { parquetMetadata, parquetRead, parquetSchema } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { parquetWriteBuffer } from "hyparquet-writer";

// ---------------------------------------------------------------------------------------------
// Parquet -> rows

export interface ParquetInfo {
  columns: string[];
  rows: number;
  rowGroups: number;
  codec: string;
}

export function parquetInfo(buffer: ArrayBuffer): ParquetInfo {
  let metadata;
  try {
    metadata = parquetMetadata(buffer);
  } catch (error) {
    throw new Error(
      `This is not a Parquet file, or it is damaged (${error instanceof Error ? error.message : String(error)}).`,
    );
  }
  return {
    columns: parquetSchema(metadata).children.map((child) => child.element.name),
    rows: Number(metadata.num_rows),
    rowGroups: metadata.row_groups.length,
    codec: metadata.row_groups[0]?.columns[0]?.meta_data?.codec ?? "UNCOMPRESSED",
  };
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** Text of a Parquet value for CSV: dates in ISO 8601 (UTC), nested values as JSON. */
export function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint")
    return String(value);
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    const date = `${pad(value.getUTCFullYear(), 4)}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`;
    const ms = value.getUTCMilliseconds();
    if (
      value.getUTCHours() === 0 &&
      value.getUTCMinutes() === 0 &&
      value.getUTCSeconds() === 0 &&
      ms === 0
    )
      return date;
    return `${date}T${pad(value.getUTCHours())}:${pad(value.getUTCMinutes())}:${pad(value.getUTCSeconds())}${ms ? `.${pad(ms, 3)}` : ""}Z`;
  }
  if (value instanceof Uint8Array) {
    let binary = "";
    for (const byte of value) binary += String.fromCharCode(byte);
    return btoa(binary);
  }
  // A Date is already a string when the replacer gets it (toJSON runs first): read the holder.
  return JSON.stringify(value, function (this: Record<string, unknown>, key: string, v: unknown) {
    const raw = this[key];
    if (raw instanceof Date) return cellText(raw);
    return typeof v === "bigint" ? v.toString() : v;
  });
}

/** Reads rows [start, end) as text cells. */
export async function readParquetRows(
  buffer: ArrayBuffer,
  start: number,
  end: number,
): Promise<string[][]> {
  let rows: unknown[][] = [];
  await parquetRead({
    file: buffer,
    compressors,
    rowFormat: "array",
    rowStart: start,
    rowEnd: end,
    onComplete: (data: unknown[][]) => {
      rows = data;
    },
  });
  return rows.map((row) => row.map(cellText));
}

// ---------------------------------------------------------------------------------------------
// Rows -> Parquet

export type ParquetColumnType = "STRING" | "INT32" | "INT64" | "DOUBLE" | "BOOLEAN" | "TIMESTAMP";

const INT = /^-?(0|[1-9]\d*)$/;
const DECIMAL = /^-?(0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?$/;
const BOOL = /^(true|false)$/i;
const ISO_DATETIME =
  /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

/** Dates without a zone are taken as UTC, so 2026-11-03 is stored as that day at 00:00 UTC. */
function isoForParse(value: string): string {
  const text = value.replace(" ", "T");
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return `${text}T00:00:00Z`;
  return /(Z|[+-]\d{2}:?\d{2})$/.test(text) ? text : `${text}Z`;
}

/**
 * Type of a column from its non-empty values. Codes with leading zeros (007, 02134) stay text,
 * so nothing is lost. Dates in ISO form become timestamps.
 */
export function inferType(values: string[]): ParquetColumnType {
  const present = values.filter((value) => value !== "");
  if (present.length === 0) return "STRING";
  if (present.every((v) => BOOL.test(v))) return "BOOLEAN";
  if (present.every((v) => INT.test(v))) {
    const fitsInt32 = present.every((v) => Math.abs(Number(v)) <= 2147483647);
    return fitsInt32 ? "INT32" : "INT64";
  }
  if (present.every((v) => DECIMAL.test(v) && Number.isFinite(Number(v)))) return "DOUBLE";
  if (present.every((v) => ISO_DATETIME.test(v) && !Number.isNaN(Date.parse(isoForParse(v)))))
    return "TIMESTAMP";
  return "STRING";
}

function convertValue(value: string, type: ParquetColumnType): unknown {
  if (value === "") return null;
  switch (type) {
    case "BOOLEAN":
      return value.toLowerCase() === "true";
    case "INT32":
    case "DOUBLE":
      return Number(value);
    case "INT64":
      return BigInt(value);
    case "TIMESTAMP":
      return new Date(Date.parse(isoForParse(value)));
    default:
      return value;
  }
}

/** Makes header names unique and non-empty: Parquet columns must have distinct names. */
export function uniqueNames(header: string[]): string[] {
  const seen = new Map<string, number>();
  return header.map((raw, i) => {
    const base = raw.replace(/^﻿/, "").trim() || `column_${i + 1}`;
    const n = (seen.get(base.toLowerCase()) ?? 0) + 1;
    seen.set(base.toLowerCase(), n);
    return n === 1 ? base : `${base}_${n}`;
  });
}

export interface CsvToParquetOptions {
  inferTypes: boolean;
  compression: "SNAPPY" | "UNCOMPRESSED";
}

export interface CsvToParquetResult {
  buffer: ArrayBuffer;
  columns: { name: string; type: ParquetColumnType }[];
}

export function rowsToParquet(
  header: string[],
  body: string[][],
  options: CsvToParquetOptions,
): CsvToParquetResult {
  const names = uniqueNames(header);
  const columns = names.map((name, c) => {
    const values = body.map((row) => row[c] ?? "");
    const type = options.inferTypes ? inferType(values) : "STRING";
    return { name, type, data: values.map((value) => convertValue(value, type)) };
  });
  const buffer = parquetWriteBuffer({
    columnData: columns.map(({ name, type, data }) => ({ name, type, data })),
    codec: options.compression,
    createdBy: "PrivateCSV (hyparquet-writer)",
  });
  return { buffer, columns: columns.map(({ name, type }) => ({ name, type })) };
}
