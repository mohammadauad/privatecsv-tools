/// <reference lib="webworker" />
import Papa from "papaparse";
import { UTF8_BOM } from "@/lib/csv/bom";
import { mapRow, planMerge } from "@/lib/csv/merger";
import { errorMessage } from "@/lib/format";
import { detectDelimiter, readFirstRow, streamCsv } from "./stream-csv";

export interface MergeRequest {
  files: File[];
  hasHeader: boolean;
  addSourceColumn: boolean;
  /** Start the output with a UTF-8 byte order mark for Excel. */
  bom: boolean;
}

export type MergeResponse =
  | { type: "progress"; fraction: number; rowsWritten: number }
  | {
      type: "done";
      blob: Blob;
      rowsWritten: number;
      columnCount: number | null;
      /** Rows that had more cells than their file's header; the extra cells were dropped. */
      overflowRows: number;
    }
  | { type: "error"; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: MergeResponse): void {
  ctx.postMessage(message);
}

async function merge({ files, hasHeader, addSourceColumn, bom }: MergeRequest): Promise<void> {
  // The output uses the first file's delimiter, so a semicolon-separated input stays that way.
  const outputDelimiter = files[0] ? await detectDelimiter(files[0]) : ",";

  // Each chunk becomes its own Blob so the browser can release (or spill to disk) the string data.
  const parts: Blob[] = bom ? [new Blob([UTF8_BOM])] : [];
  let wroteAny = false;
  const write = (rows: string[][]) => {
    if (rows.length === 0) return;
    const text = Papa.unparse(rows, { delimiter: outputDelimiter });
    parts.push(new Blob([(wroteAny ? "\r\n" : "") + text]));
    wroteAny = true;
  };

  const plan = hasHeader
    ? planMerge(await Promise.all(files.map(readFirstRow)), addSourceColumn)
    : null;
  if (plan) write([plan.columns]);

  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  let bytesBefore = 0;
  let rowsWritten = 0;
  let overflowRows = 0;

  for (const [fileIndex, file] of files.entries()) {
    let headerSkipped = !hasHeader;
    await streamCsv(file, (chunk) => {
      let rows = chunk.data;
      if (!headerSkipped && rows.length > 0) {
        rows = rows.slice(1);
        headerSkipped = true;
      }
      if (plan) {
        const mapping = plan.mappings[fileIndex]!;
        const source = addSourceColumn ? file.name : null;
        rows = rows.map((row) => {
          if (row.length > mapping.length) overflowRows += 1;
          return mapRow(row, mapping, plan.columns.length, source);
        });
      }
      write(rows);
      rowsWritten += rows.length;
      const done = bytesBefore + Math.min(chunk.meta.cursor, file.size);
      post({ type: "progress", fraction: totalBytes > 0 ? done / totalBytes : 1, rowsWritten });
    });
    bytesBefore += file.size;
  }

  post({
    type: "done",
    blob: new Blob(parts, { type: "text/csv;charset=utf-8" }),
    rowsWritten,
    columnCount: plan ? plan.columns.length : null,
    overflowRows,
  });
}

ctx.onmessage = (event: MessageEvent<MergeRequest>) => {
  merge(event.data).catch((error: unknown) =>
    post({ type: "error", message: errorMessage(error) }),
  );
};
