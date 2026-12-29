/// <reference lib="webworker" />
import { toJsonValue, uniqueKeys } from "@/lib/excel/cells";
import { errorMessage } from "@/lib/format";
import { listSheets, readSheetRows } from "./workbook";

export type ExcelToJsonRequest =
  | { type: "inspect"; file: File }
  | { type: "convert"; file: File; sheet: string; hasHeader: boolean; pretty: boolean };

export type ExcelToJsonResponse =
  | { type: "sheets"; names: string[] }
  | { type: "done"; blob: Blob; recordCount: number; keys: string[] }
  | { type: "error"; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

async function handle(request: ExcelToJsonRequest): Promise<ExcelToJsonResponse> {
  if (request.type === "inspect") {
    return { type: "sheets", names: await listSheets(request.file) };
  }

  const { file, sheet, hasHeader, pretty } = request;
  const { rows } = await readSheetRows(file, sheet);

  let output: unknown[];
  let keys: string[] = [];
  if (hasHeader) {
    keys = uniqueKeys(rows[0] ?? []);
    output = rows
      .slice(1)
      .map((row) => Object.fromEntries(keys.map((key, i) => [key, toJsonValue(row[i])])));
  } else {
    output = rows.map((row) => row.map(toJsonValue));
  }

  const json = JSON.stringify(output, null, pretty ? 2 : undefined);
  return {
    type: "done",
    blob: new Blob([json], { type: "application/json;charset=utf-8" }),
    recordCount: output.length,
    keys,
  };
}

ctx.onmessage = (event: MessageEvent<ExcelToJsonRequest>) => {
  handle(event.data)
    .then((message) => ctx.postMessage(message))
    .catch((error: unknown) => ctx.postMessage({ type: "error", message: errorMessage(error) }));
};
