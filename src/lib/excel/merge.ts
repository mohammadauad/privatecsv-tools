/**
 * Merges Excel workbooks: either every sheet becomes a tab of one workbook, or every row is
 * stacked into one sheet with columns matched by header name. Only imported by the merge worker,
 * so SheetJS stays out of the page bundles.
 */
import * as XLSX from "xlsx";
import { planMerge } from "@/lib/csv/merger";
import { columnWidths, EXCEL_MAX_COLUMNS, EXCEL_MAX_ROWS, formatExcelDate } from "./cells";
import { serialToText } from "./sheet";

export interface MergeExcelOptions {
  /** "sheets": one tab per input sheet. "stack": all rows in one sheet. */
  mode: "sheets" | "stack";
  /** Take only the first sheet of each file, or all of them. */
  sheets: "first" | "all";
  /** Stack mode: the first row of each sheet is a header (columns matched by name). */
  hasHeader: boolean;
  /** Stack mode: add a column telling which file (and sheet) each row comes from. */
  addSourceColumn: boolean;
}

export interface MergeInput {
  fileName: string;
  /** Opened with MERGE_READ_OPTIONS. */
  workbook: XLSX.WorkBook;
  /** The file is a text table named .xls (see `isTextTable`). */
  textTable?: boolean;
}

/** Keeps every number format, so dates, times, percentages and currencies look the same. */
export const MERGE_READ_OPTIONS = { cellNF: true } satisfies XLSX.ParsingOptions;

export interface MergeExcelResult {
  workbook: XLSX.WorkBook;
  /** Data rows written (headers not counted in stack mode). */
  rows: number;
  sheetNames: string[];
  notes: string[];
}

const INVALID_SHEET_CHARS = /[\\/?*[\]:]/g;

/** Excel sheet names: at most 31 characters, none of \ / ? * [ ] :, unique ignoring case. */
export function uniqueSheetName(wanted: string, used: Set<string>): string {
  const base =
    wanted
      .replace(INVALID_SHEET_CHARS, " ")
      .replace(/^'+|'+$/g, "")
      .trim() || "Sheet";
  let name = base.slice(0, 31);
  for (let n = 2; used.has(name.toLowerCase()); n++) {
    const suffix = ` (${n})`;
    name = base.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(name.toLowerCase());
  return name;
}

const stripExtension = (fileName: string) => fileName.replace(/\.[^.]+$/, "");

function selectedSheets(input: MergeInput, which: MergeExcelOptions["sheets"]): string[] {
  const names = input.workbook.SheetNames;
  return which === "first" ? names.slice(0, 1) : names;
}

/**
 * Makes the cells of a workbook safe to copy into another one: dates of the 1904 system are moved
 * to the 1900 system of the output, and text tables keep their codes and dates as written.
 */
function normalizeCells({ workbook, textTable }: MergeInput): void {
  const date1904 = workbook.Workbook?.WBProps?.date1904 === true;
  if (!date1904 && !textTable) return;
  for (const sheet of Object.values(workbook.Sheets)) {
    for (const [address, cell] of Object.entries(sheet) as [string, XLSX.CellObject][]) {
      if (address.startsWith("!") || cell.t !== "n" || typeof cell.v !== "number") continue;
      if (textTable) {
        if (cell.w !== undefined && cell.w !== String(cell.v)) {
          sheet[address] = { t: "s", v: cell.w } satisfies XLSX.CellObject;
        }
      } else if (cell.v >= 1 && isDateFormat(cell.z) && !/\[(h+|m+|s+)\]/i.test(String(cell.z))) {
        cell.v += 1462;
        delete cell.w;
      }
    }
  }
  if (date1904) workbook.Workbook!.WBProps!.date1904 = false;
}

const isDateFormat = (format: unknown) =>
  typeof format === "string" && Boolean(XLSX.SSF.is_date(format));

type Cell = XLSX.CellObject | null;

/** The cells of a sheet with their type and number format, without empty rows and columns. */
function sheetRows(sheet: XLSX.WorkSheet): Cell[][] {
  if (!sheet["!ref"]) return [];
  const range = XLSX.utils.decode_range(sheet["!ref"]);
  const columns = Array.from({ length: range.e.c - range.s.c + 1 }, (_, i) =>
    XLSX.utils.encode_col(range.s.c + i),
  );
  const rows: Cell[][] = [];
  let width = 0;
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row = columns.map((column, i): Cell => {
      const cell = sheet[`${column}${r + 1}`] as XLSX.CellObject | undefined;
      if (!cell || cell.t === "z" || cell.v === undefined || cell.v === null) return null;
      if (cell.v !== "") width = Math.max(width, i + 1);
      // Formulas are copied as their result: their references would point to the wrong rows.
      const z = cell.z ?? (cell.t === "d" ? "yyyy-mm-dd" : undefined);
      return z === undefined ? { t: cell.t, v: cell.v } : { t: cell.t, v: cell.v, z };
    });
    if (row.some((cell) => cell !== null)) rows.push(row);
  }
  return rows.map((row) => row.slice(0, width));
}

function cellText(cell: Cell): string {
  if (!cell) return "";
  if (cell.v instanceof Date) return formatExcelDate(cell.v);
  if (typeof cell.v === "number" && isDateFormat(cell.z)) {
    return serialToText(cell.v, String(cell.z));
  }
  return String(cell.v);
}

export function mergeWorkbooks(inputs: MergeInput[], options: MergeExcelOptions): MergeExcelResult {
  for (const input of inputs) normalizeCells(input);
  const out = XLSX.utils.book_new();
  const notes: string[] = [];
  const several = options.sheets === "all";

  if (options.mode === "sheets") {
    const used = new Set<string>();
    let rows = 0;
    for (const input of inputs) {
      for (const sheetName of selectedSheets(input, options.sheets)) {
        const sheet = input.workbook.Sheets[sheetName]!;
        const wanted =
          several && input.workbook.SheetNames.length > 1
            ? `${stripExtension(input.fileName)} - ${sheetName}`
            : stripExtension(input.fileName);
        const name = uniqueSheetName(wanted, used);
        XLSX.utils.book_append_sheet(out, sheet, name);
        rows += sheetRows(sheet).length;
      }
    }
    if (out.SheetNames.length === 0) throw new Error("The files have no sheets to merge.");
    return { workbook: out, rows, sheetNames: out.SheetNames, notes };
  }

  // Stack: every selected sheet's rows go into one sheet.
  const parts: { source: string; rows: Cell[][] }[] = [];
  for (const input of inputs) {
    for (const sheetName of selectedSheets(input, options.sheets)) {
      const rows = sheetRows(input.workbook.Sheets[sheetName]!);
      if (rows.length === 0) continue;
      const source =
        several && input.workbook.SheetNames.length > 1
          ? `${input.fileName} / ${sheetName}`
          : input.fileName;
      parts.push({ source, rows });
    }
  }
  if (parts.length === 0) throw new Error("The files have no data to merge.");

  const merged: (Cell | string)[][] = [];
  if (options.hasHeader) {
    const plan = planMerge(
      parts.map((part) => (part.rows[0] ?? []).map(cellText)),
      options.addSourceColumn,
    );
    merged.push(plan.columns);
    parts.forEach((part, p) => {
      const mapping = plan.mappings[p]!;
      for (const row of part.rows.slice(1)) {
        const target: (Cell | string)[] = new Array(plan.columns.length).fill(null);
        row.forEach((cell, i) => {
          if (i < mapping.length) target[mapping[i]!] = cell;
        });
        if (options.addSourceColumn) target[plan.columns.length - 1] = part.source;
        merged.push(target);
      }
    });
    const dataColumns = plan.columns.length - (options.addSourceColumn ? 1 : 0);
    if (parts.some((part) => (part.rows[0] ?? []).length !== dataColumns))
      notes.push(
        `The files do not all have the same columns. They were matched by header name into ${dataColumns} columns; cells under a header missing from a file are left empty.`,
      );
  } else {
    for (const part of parts) for (const row of part.rows) merged.push(row);
  }

  if (merged.length > EXCEL_MAX_ROWS)
    throw new Error(
      `The merged data has ${merged.length.toLocaleString("en-US")} rows, more than an Excel sheet can hold (${EXCEL_MAX_ROWS.toLocaleString("en-US")}). Use “One sheet per file” instead.`,
    );
  const width = merged.reduce((max, row) => Math.max(max, row.length), 0);
  if (width > EXCEL_MAX_COLUMNS)
    throw new Error(`The merged data has ${width} columns, more than an Excel sheet can hold.`);

  const sheet = XLSX.utils.aoa_to_sheet(merged);
  sheet["!cols"] = columnWidths(
    merged
      .slice(0, 200)
      .map((row) => row.map((cell) => (typeof cell === "string" ? cell : cellText(cell)))),
  ).map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(out, sheet, "Merged");
  return {
    workbook: out,
    rows: merged.length - (options.hasHeader ? 1 : 0),
    sheetNames: out.SheetNames,
    notes,
  };
}
