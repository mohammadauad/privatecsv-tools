/// <reference lib="webworker" />
import Papa from "papaparse";
import { UTF8_BOM } from "@/lib/csv/bom";
import { errorMessage } from "@/lib/format";
import { unescapeTsvValue } from "@/lib/table/tsv";
import type { ConvertRequest, ConvertResponse } from "./protocol";
import { streamCsv } from "./stream-csv";

export interface TsvToCsvOptions {
  delimiter: "," | ";";
  /** Turn \t, \n and \\ back into characters (PostgreSQL and MySQL exports). */
  unescape: boolean;
  bom: boolean;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: ConvertResponse): void {
  ctx.postMessage(message);
}

async function convert({ file, delimiter, unescape, bom }: ConvertRequest<TsvToCsvOptions>) {
  const parts: string[] = bom ? [UTF8_BOM] : [];
  let columns: string[] = [];
  let rowCount = 0;
  let width = 0;
  let ragged = false;
  await streamCsv(
    file,
    (chunk) => {
      const rows = unescape ? chunk.data.map((row) => row.map(unescapeTsvValue)) : chunk.data;
      if (rowCount === 0 && rows[0]) {
        columns = rows[0];
        width = rows[0].length;
      }
      if (rows.some((row) => row.length !== width)) ragged = true;
      if (rows.length > 0) {
        parts.push(
          (rowCount > 0 ? "\r\n" : "") + Papa.unparse(rows, { delimiter, newline: "\r\n" }),
        );
      }
      rowCount += rows.length;
      post({
        type: "progress",
        fraction: file.size > 0 ? Math.min(chunk.meta.cursor / file.size, 1) : 1,
      });
    },
    // Unescaped TSV has no quoting at all: a stray quote must stay a character.
    { delimiter: "\t", ...(unescape ? { quoteChar: "\u0000" } : {}) },
  );
  if (rowCount === 0) throw new Error("This file has no rows.");
  const notes: string[] = [];
  if (width === 1 && !columns[0]?.includes("\t")) {
    notes.push("Only one column was found: check that the file really is separated by tabs.");
  }
  if (ragged) {
    notes.push(
      "Some rows have a different number of fields than the first one. The CSV validator lists them.",
    );
  }
  post({
    type: "done",
    blob: new Blob(parts, { type: "text/csv;charset=utf-8" }),
    rowCount: Math.max(0, rowCount - 1),
    columns,
    notes,
  });
}

ctx.onmessage = (event: MessageEvent<ConvertRequest<TsvToCsvOptions>>) => {
  convert(event.data).catch((error: unknown) =>
    post({ type: "error", message: errorMessage(error) }),
  );
};
