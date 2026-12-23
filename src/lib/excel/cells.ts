import type { Scalar } from "@/lib/json/flatten";

/** Excel's hard limits for a worksheet. */
export const EXCEL_MAX_ROWS = 1_048_576;
export const EXCEL_MAX_COLUMNS = 16_384;
export const EXCEL_MAX_CELL_CHARS = 32_767;

/** Makes a valid worksheet name: no []:*?/\ characters, at most 31 characters, never empty. */
export function toSheetName(name: string): string {
  const cleaned = name
    .replace(/[[\]:*?/\\]/g, " ")
    .replace(/^'+|'+$/g, "")
    .trim()
    .slice(0, 31);
  return cleaned.trim() || "Sheet1";
}

/** Column widths in characters, from the longest value among the first rows (6 to 50). */
export function columnWidths(rows: readonly (readonly unknown[])[], sample = 200): number[] {
  const widths: number[] = [];
  for (const row of rows.slice(0, sample)) {
    row.forEach((cell, i) => {
      const length = cell === null || cell === undefined ? 0 : String(cell).length;
      widths[i] = Math.max(widths[i] ?? 6, Math.min(length + 1, 50));
    });
  }
  return widths;
}

/** Text form of a cell for CSV and XML output. */
export function scalarToText(value: Scalar, booleans: "lower" | "upper" = "lower"): string {
  if (value === null) return "";
  if (typeof value === "boolean") {
    const text = String(value);
    return booleans === "upper" ? text.toUpperCase() : text;
  }
  return String(value);
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/**
 * Formats a date read by SheetJS. SheetJS returns the cell's wall-clock value as a local-time Date,
 * so local getters must be used: toISOString() would shift the day in non-UTC time zones.
 */
export function formatExcelDate(date: Date): string {
  const day = `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const h = date.getHours();
  const m = date.getMinutes();
  const s = date.getSeconds();
  return h === 0 && m === 0 && s === 0 ? day : `${day}T${pad(h)}:${pad(m)}:${pad(s)}`;
}

/**
 * Removes binary floating-point noise from a stored number. Excel keeps 15 significant digits and
 * shows 298.8 for a formula result stored as 298.79999999999995; so does the output. Whole numbers
 * are left alone.
 */
export function cleanExcelNumber(value: number): number {
  if (!Number.isFinite(value) || Number.isInteger(value)) return value;
  return Number(value.toPrecision(15));
}

/** Converts a SheetJS cell value to a JSON-friendly value. */
export function toJsonValue(value: unknown): Scalar {
  if (value instanceof Date) return formatExcelDate(value);
  if (value === undefined || value === null) return null;
  if (typeof value === "number") return cleanExcelNumber(value);
  if (typeof value === "string" || typeof value === "boolean") {
    return value;
  }
  return String(value);
}

/** Truncates text that would not fit in one Excel cell; returns whether it was truncated. */
export function fitExcelCell(value: Scalar): { value: Scalar; truncated: boolean } {
  if (typeof value === "string" && value.length > EXCEL_MAX_CELL_CHARS) {
    return { value: value.slice(0, EXCEL_MAX_CELL_CHARS), truncated: true };
  }
  return { value, truncated: false };
}

/**
 * Makes header names usable as JSON keys: empty headers become "column<N>" and duplicates get a
 * numeric suffix, so no value is silently overwritten.
 */
export function uniqueKeys(headers: unknown[]): string[] {
  const used = new Set<string>();
  return headers.map((header, i) => {
    const base =
      header === null || header === undefined || String(header).trim() === ""
        ? `column${i + 1}`
        : String(header instanceof Date ? formatExcelDate(header) : header).trim();
    let key = base;
    for (let n = 2; used.has(key); n += 1) key = `${base}_${n}`;
    used.add(key);
    return key;
  });
}
