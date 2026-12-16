/// <reference lib="webworker" />
import * as XLSX from "xlsx";
import { columnWidths } from "@/lib/excel/cells";
import { errorMessage, plural } from "@/lib/format";
import type { ConvertRequest, ConvertResponse } from "./protocol";
import { readWorkbook, XLSX_TYPE } from "./workbook";

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: ConvertResponse): void {
  ctx.postMessage(message);
}

/** Apple Numbers -> .xlsx with every sheet (Numbers tables) kept as its own worksheet. */
async function convert({ file }: ConvertRequest<Record<string, never>>): Promise<void> {
  const workbook = readWorkbook(await file.arrayBuffer(), { cellDates: true });
  post({ type: "progress", fraction: 0.5 });
  if (workbook.SheetNames.length === 0) throw new Error("This Numbers file has no sheets.");

  let rowCount = 0;
  let firstRow: string[] = [];
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name]!;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: null,
      blankrows: false,
    });
    rowCount += rows.length;
    if (firstRow.length === 0 && rows[0])
      firstRow = rows[0].map((cell) => (cell === null ? "" : String(cell)));
    sheet["!cols"] = columnWidths(rows).map((wch) => ({ wch }));
    // Dates read from Numbers have no Excel number format yet: show them as dates.
    for (const address of Object.keys(sheet)) {
      const cell = sheet[address] as XLSX.CellObject | undefined;
      if (!address.startsWith("!") && cell?.t === "d" && !cell.z) cell.z = "yyyy-mm-dd";
    }
  }
  if (rowCount === 0) throw new Error("This Numbers file has no data in any sheet.");

  const data = XLSX.write(workbook, {
    type: "array",
    bookType: "xlsx",
    compression: true,
  }) as ArrayBuffer;
  const notes =
    workbook.SheetNames.length > 1
      ? [`${plural(workbook.SheetNames.length, "sheet")} kept: ${workbook.SheetNames.join(", ")}.`]
      : [];
  post({
    type: "done",
    blob: new Blob([data], { type: XLSX_TYPE }),
    rowCount: Math.max(rowCount - 1, 0),
    columns: firstRow,
    notes,
  });
}

ctx.onmessage = (event: MessageEvent<ConvertRequest<Record<string, never>>>) => {
  convert(event.data).catch((error: unknown) =>
    post({ type: "error", message: errorMessage(error) }),
  );
};
