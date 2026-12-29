/// <reference lib="webworker" />
import Papa from "papaparse";
import { UTF8_BOM } from "@/lib/csv/bom";
import { scalarToText, toJsonValue } from "@/lib/excel/cells";
import { errorMessage } from "@/lib/format";
import type { SheetRequest, SheetResponse } from "./protocol";
import { listSheets, readSheetRows } from "./workbook";

export interface ExcelToCsvOptions {
  delimiter: "," | ";" | "\t";
  /** Write the text Excel displays (number formats, local dates) instead of the stored values. */
  formatted: boolean;
  /** Start the output with a UTF-8 byte order mark for Excel. */
  bom: boolean;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;

async function handle(request: SheetRequest<ExcelToCsvOptions>): Promise<SheetResponse> {
  if (request.type === "inspect") {
    return { type: "sheets", names: await listSheets(request.file) };
  }

  const { file, sheet, delimiter, formatted, bom } = request;
  const { rows: cells, notes } = await readSheetRows(file, sheet, formatted);
  if (cells.length === 0) throw new Error(`Sheet "${sheet}" is empty.`);
  const rows = cells.map((row) =>
    row.map((cell) =>
      formatted ? (cell === null ? "" : String(cell)) : scalarToText(toJsonValue(cell), "upper"),
    ),
  );

  const csv = (bom ? UTF8_BOM : "") + Papa.unparse(rows, { delimiter });
  return {
    type: "done",
    blob: new Blob([csv], { type: "text/csv;charset=utf-8" }),
    rowCount: Math.max(rows.length - 1, 0),
    columns: rows[0] ?? [],
    notes,
  };
}

ctx.onmessage = (event: MessageEvent<SheetRequest<ExcelToCsvOptions>>) => {
  handle(event.data)
    .then((message) => ctx.postMessage(message))
    .catch((error: unknown) => ctx.postMessage({ type: "error", message: errorMessage(error) }));
};
