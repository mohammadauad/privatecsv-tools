import * as XLSX from "xlsx";
import { columnWidths, EXCEL_MAX_COLUMNS, EXCEL_MAX_ROWS, fitExcelCell } from "@/lib/excel/cells";
import {
  isTextTable,
  isUtf8,
  readSheet,
  SHEET_READ_OPTIONS,
  type SheetCells,
} from "@/lib/excel/sheet";
import { errorMessage, plural } from "@/lib/format";
import type { Scalar } from "@/lib/json/flatten";

// SheetJS is only imported by workers, so it never ends up in the page bundles.

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function readWorkbook(data: ArrayBuffer, options: XLSX.ParsingOptions): XLSX.WorkBook {
  try {
    // Text files named .xls have no encoding of their own; SheetJS would not try UTF-8.
    const encoding = isTextTable(data) && isUtf8(data) ? { codepage: 65001 } : {};
    return XLSX.read(data, { type: "array", ...encoding, ...options });
  } catch (error) {
    const detail = errorMessage(error);
    if (/password/i.test(detail)) {
      throw new Error(
        "This workbook is protected by a password or encrypted, so it cannot be read here. Open it in Excel, remove the password (File > Info > Protect Workbook), save it and try again.",
      );
    }
    throw new Error(`This file could not be read as a spreadsheet (${detail}).`);
  }
}

export async function listSheets(file: File): Promise<string[]> {
  // bookSheets only parses the workbook index, which is fast even for large files.
  return readWorkbook(await file.arrayBuffer(), { bookSheets: true }).SheetNames;
}

/** Reads the cells of one sheet, see `readSheet`. */
export async function readSheetRows(
  file: File,
  sheet: string,
  formatted = false,
): Promise<SheetCells> {
  const data = await file.arrayBuffer();
  const workbook = readWorkbook(data, { ...SHEET_READ_OPTIONS, sheets: sheet });
  return readSheet(workbook, sheet, { formatted, textTable: isTextTable(data) });
}

/**
 * Builds a one-sheet .xlsx file. Fails when the data exceeds Excel's row or column limits and
 * shortens text longer than a cell can hold, returning a note about it.
 */
export function writeXlsx(rows: Scalar[][], sheetName: string): { blob: Blob; notes: string[] } {
  if (rows.length > EXCEL_MAX_ROWS) {
    throw new Error(
      `This data has ${rows.length.toLocaleString("en-US")} rows, more than an Excel sheet can hold (${EXCEL_MAX_ROWS.toLocaleString("en-US")}). Split it or convert it to CSV instead.`,
    );
  }
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  if (width > EXCEL_MAX_COLUMNS) {
    throw new Error(
      `This data has ${width.toLocaleString("en-US")} columns, more than an Excel sheet can hold (${EXCEL_MAX_COLUMNS.toLocaleString("en-US")}).`,
    );
  }

  let truncatedCells = 0;
  const fitted = rows.map((row) =>
    row.map((cell) => {
      const { value, truncated } = fitExcelCell(cell);
      if (truncated) truncatedCells += 1;
      return value;
    }),
  );

  const worksheet = XLSX.utils.aoa_to_sheet(fitted);
  worksheet["!cols"] = columnWidths(fitted).map((wch) => ({ wch }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  const data = XLSX.write(workbook, {
    type: "array",
    bookType: "xlsx",
    compression: true,
  }) as ArrayBuffer;

  const notes =
    truncatedCells > 0
      ? [
          `${plural(truncatedCells, "cell")} exceeded Excel's limit of 32,767 characters and were shortened. Convert to CSV to keep the full text.`,
        ]
      : [];
  return { blob: new Blob([data], { type: XLSX_TYPE }), notes };
}
