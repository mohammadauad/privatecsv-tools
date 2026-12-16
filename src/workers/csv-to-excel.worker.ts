/// <reference lib="webworker" />
import { EXCEL_MAX_ROWS, toSheetName } from "@/lib/excel/cells";
import { baseName, errorMessage } from "@/lib/format";
import type { Scalar } from "@/lib/json/flatten";
import { inferValue } from "@/lib/values";
import type { ConvertRequest, ConvertResponse } from "./protocol";
import { streamCsv } from "./stream-csv";
import { writeXlsx } from "./workbook";

export interface CsvToExcelOptions {
  hasHeader: boolean;
  /** Store plain numbers and true/false as Excel numbers and booleans instead of text. */
  inferTypes: boolean;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: ConvertResponse): void {
  ctx.postMessage(message);
}

async function convert({
  file,
  hasHeader,
  inferTypes,
}: ConvertRequest<CsvToExcelOptions>): Promise<void> {
  const rows: Scalar[][] = [];
  let total = 0;
  await streamCsv(file, (chunk) => {
    for (const row of chunk.data) {
      total += 1;
      // Past the limit rows are only counted, so the error can say how many there are.
      if (total > EXCEL_MAX_ROWS) continue;
      const isHeader = hasHeader && total === 1;
      rows.push(
        row.map((cell) => {
          if (cell === "") return null;
          return inferTypes && !isHeader ? inferValue(cell) : cell;
        }),
      );
    }
    post({
      type: "progress",
      fraction: file.size > 0 ? Math.min(chunk.meta.cursor / file.size, 1) : 1,
    });
  });
  if (total > EXCEL_MAX_ROWS) {
    throw new Error(
      `This file has ${total.toLocaleString("en-US")} rows, more than an Excel sheet can hold (${EXCEL_MAX_ROWS.toLocaleString("en-US")}). Split it into smaller CSV files first.`,
    );
  }

  const { blob, notes } = writeXlsx(rows, toSheetName(baseName(file.name)));
  post({
    type: "done",
    blob,
    rowCount: hasHeader ? Math.max(rows.length - 1, 0) : rows.length,
    columns: hasHeader ? (rows[0] ?? []).map((cell) => String(cell ?? "")) : [],
    notes,
  });
}

ctx.onmessage = (event: MessageEvent<ConvertRequest<CsvToExcelOptions>>) => {
  convert(event.data).catch((error: unknown) =>
    post({ type: "error", message: errorMessage(error) }),
  );
};
