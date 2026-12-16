/// <reference lib="webworker" />
import Papa from "papaparse";
import { UTF8_BOM } from "@/lib/csv/bom";
import { errorMessage, plural } from "@/lib/format";
import { parquetInfo, readParquetRows } from "@/lib/parquet/parquet";
import type { ConvertRequest, ConvertResponse } from "./protocol";

export interface ParquetToCsvOptions {
  delimiter: "," | ";" | "\t";
  bom: boolean;
}

/** Rows read and written per step, so large files stream into the CSV with progress. */
const CHUNK_ROWS = 50_000;

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: ConvertResponse): void {
  ctx.postMessage(message);
}

async function convert({
  file,
  delimiter,
  bom,
}: ConvertRequest<ParquetToCsvOptions>): Promise<void> {
  const buffer = await file.arrayBuffer();
  const info = parquetInfo(buffer);
  const parts: BlobPart[] = [(bom ? UTF8_BOM : "") + Papa.unparse([info.columns], { delimiter })];
  for (let start = 0; start < info.rows; start += CHUNK_ROWS) {
    const rows = await readParquetRows(buffer, start, Math.min(start + CHUNK_ROWS, info.rows));
    if (rows.length) parts.push("\r\n" + Papa.unparse(rows, { delimiter }));
    post({
      type: "progress",
      fraction: Math.min(1, (start + CHUNK_ROWS) / Math.max(info.rows, 1)),
    });
  }
  post({
    type: "done",
    blob: new Blob(parts, { type: "text/csv;charset=utf-8" }),
    rowCount: info.rows,
    columns: info.columns,
    notes: [
      `${plural(info.rowGroups, "row group")}, ${info.codec.toLowerCase()} compression. Nested values are written as JSON and dates as ISO 8601 (UTC).`,
    ],
  });
}

ctx.onmessage = (event: MessageEvent<ConvertRequest<ParquetToCsvOptions>>) => {
  convert(event.data).catch((error: unknown) =>
    post({ type: "error", message: errorMessage(error) }),
  );
};
