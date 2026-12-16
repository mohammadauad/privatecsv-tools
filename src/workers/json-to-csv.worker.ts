/// <reference lib="webworker" />
import Papa from "papaparse";
import { UTF8_BOM } from "@/lib/csv/bom";
import { errorMessage } from "@/lib/format";
import { readJsonTable } from "./json-input";

export interface JsonTableRequest {
  file: File;
  /** CSV output only: start the file with a UTF-8 byte order mark for Excel. */
  bom?: boolean;
}

export type JsonTableResponse =
  | {
      type: "done";
      blob: Blob;
      rowCount: number;
      columns: string[];
      recordsPath: string | null;
      /** Warnings shown under the download, e.g. cells shortened to fit Excel's limit. */
      notes: string[];
    }
  | { type: "error"; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

async function convert({ file, bom }: JsonTableRequest): Promise<JsonTableResponse> {
  const { columns, rows, recordsPath } = await readJsonTable(file);
  const csv =
    (bom ? UTF8_BOM : "") + Papa.unparse([columns, ...rows.map((row) => row.map((v) => v ?? ""))]);
  return {
    type: "done",
    blob: new Blob([csv], { type: "text/csv;charset=utf-8" }),
    rowCount: rows.length,
    columns,
    recordsPath,
    notes: [],
  };
}

ctx.onmessage = (event: MessageEvent<JsonTableRequest>) => {
  convert(event.data)
    .then((message) => ctx.postMessage(message))
    .catch((error: unknown) => ctx.postMessage({ type: "error", message: errorMessage(error) }));
};
