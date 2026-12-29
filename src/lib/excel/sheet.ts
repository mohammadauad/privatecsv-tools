/**
 * Reads the cells of one worksheet. Only imported by workers and tests, so SheetJS stays out of
 * the page bundles.
 */
import * as XLSX from "xlsx";

/** Workbooks read by `readSheet` need these options (stubs reveal formulas without a value). */
export const SHEET_READ_OPTIONS = {
  dense: true,
  cellNF: true,
  sheetStubs: true,
} satisfies XLSX.ParsingOptions;

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/**
 * Text of a number stored with a date or time format: "2024-01-15", "2024-01-15T10:29:59",
 * "08:30:00" for a time of day and "26:30:00" for a duration. Works on the stored number, rounded
 * to the second, because a JavaScript Date turns times into 1899 and can lose a second.
 */
export function serialToText(serial: number, format: string, date1904 = false): string {
  const codes = format.replace(/"[^"]*"|\\./g, "");
  const total = Math.round(serial * 86_400);
  const clock = (seconds: number) =>
    `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;

  if (/\[(h+|m+|s+)\]/i.test(codes)) return (total < 0 ? "-" : "") + clock(Math.abs(total));
  const hasDate = /[yd]/i.test(codes.replace(/\[[^\]]*\]/g, ""));
  if (total >= 0 && total < 86_400 && (total > 0 || !hasDate)) return clock(total);

  const day = Math.floor(total / 86_400) + (date1904 ? 1462 : 0);
  const seconds = total - Math.floor(total / 86_400) * 86_400;
  // Excel counts a February 29, 1900 that never existed, so earlier days are one off.
  const date = new Date(Date.UTC(1899, 11, day < 60 ? 31 : 30) + day * 86_400_000);
  const text = `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  return seconds === 0 ? text : `${text}T${clock(seconds)}`;
}

/**
 * Whether a file is delimited text or an HTML table, which many exports name .xls. Real workbooks
 * are zip or binary files, and XML spreadsheets have typed cells.
 */
export function isTextTable(data: ArrayBuffer): boolean {
  const head = new TextDecoder("windows-1252").decode(data.slice(0, 4096));
  if (/^(PK|ÐÏ|ID;|TABLE\r?\n)|[\0-\x08]/.test(head)) return false;
  return !/<(\w+:)?Workbook\b|office:document/i.test(head);
}

export function isUtf8(data: ArrayBuffer): boolean {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(data);
    return true;
  } catch {
    return false;
  }
}

export interface SheetReadOptions {
  /** Every cell is the text Excel displays instead of the stored value. */
  formatted?: boolean;
  /** The file is a text table (`isTextTable`): cells that are not plain numbers stay as written. */
  textTable?: boolean;
}

export interface SheetCells {
  /** Rows of equal width without empty rows; empty cells are null. */
  rows: (string | number | boolean | Date | null)[][];
  /** Remarks about cells that hold no value. */
  notes: string[];
}

/** Reads a sheet of a workbook opened with SHEET_READ_OPTIONS. */
export function readSheet(
  workbook: XLSX.WorkBook,
  sheetName: string,
  { formatted = false, textTable = false }: SheetReadOptions = {},
): SheetCells {
  const worksheet = workbook.Sheets[sheetName];
  if (!worksheet) throw new Error(`Sheet "${sheetName}" was not found.`);
  const date1904 = workbook.Workbook?.WBProps?.date1904 === true;
  const firstColumn = worksheet["!ref"] ? XLSX.utils.decode_range(worksheet["!ref"]).s.c : 0;
  let errors = 0;
  let uncalculated = 0;

  const cellValue = (cell: XLSX.CellObject | undefined): SheetCells["rows"][number][number] => {
    if (!cell) return null;
    if (cell.t === "z" || cell.v === undefined || cell.v === null) {
      if (cell.f) uncalculated += 1;
      return null;
    }
    if (formatted) return XLSX.utils.format_cell(cell);
    if (cell.t === "e") {
      errors += 1;
      return null;
    }
    if (cell.t !== "n" || typeof cell.v !== "number") return cell.v;
    if (textTable) return cell.w === undefined || cell.w === String(cell.v) ? cell.v : cell.w;
    return typeof cell.z === "string" && XLSX.SSF.is_date(cell.z)
      ? serialToText(cell.v, cell.z, date1904)
      : cell.v;
  };

  const rows: SheetCells["rows"] = [];
  let width = 0;
  for (const cells of (worksheet["!data"] ?? []) as (XLSX.CellObject | undefined)[][]) {
    if (!cells) continue;
    const row: SheetCells["rows"][number] = [];
    let hasValue = false;
    for (let c = firstColumn; c < cells.length; c++) {
      const value = cellValue(cells[c]);
      row.push(value);
      if (value === null) continue;
      hasValue = true;
      if (value !== "") width = Math.max(width, row.length);
    }
    if (hasValue) rows.push(row);
  }
  // Columns after the last value only carry formatting.
  for (const row of rows) {
    while (row.length < width) row.push(null);
    row.length = width;
  }

  const notes: string[] = [];
  const count = (n: number) => n.toLocaleString("en-US");
  if (errors > 0) {
    notes.push(
      `Cells with an Excel error such as #N/A or #DIV/0!: ${count(errors)}. They are empty in the output.`,
    );
  }
  if (uncalculated > 0) {
    notes.push(
      `Formulas saved without a result: ${count(uncalculated)}. They are empty in the output. Open the workbook in Excel, save it and convert it again.`,
    );
  }
  return { rows, notes };
}
