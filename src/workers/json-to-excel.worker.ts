/// <reference lib="webworker" />
import { errorMessage } from "@/lib/format";
import { readJsonTable } from "./json-input";
import type { JsonTableRequest, JsonTableResponse } from "./json-to-csv.worker";
import { writeXlsx } from "./workbook";

const ctx = self as unknown as DedicatedWorkerGlobalScope;

async function convert({ file }: JsonTableRequest): Promise<JsonTableResponse> {
  const { columns, rows, recordsPath } = await readJsonTable(file);
  const { blob, notes } = writeXlsx([columns, ...rows], "Data");
  return {
    type: "done",
    blob,
    rowCount: rows.length,
    columns,
    recordsPath,
    notes,
  };
}

ctx.onmessage = (event: MessageEvent<JsonTableRequest>) => {
  convert(event.data)
    .then((message) => ctx.postMessage(message))
    .catch((error: unknown) => ctx.postMessage({ type: "error", message: errorMessage(error) }));
};
