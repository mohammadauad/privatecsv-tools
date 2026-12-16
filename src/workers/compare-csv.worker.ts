/// <reference lib="webworker" />
import Papa from "papaparse";
import { UTF8_BOM } from "@/lib/csv/bom";
import {
  compareRows,
  diffRows,
  suggestKeyColumn,
  type CompareOptions,
  type CompareStats,
  type DiffRow,
} from "@/lib/csv/comparer";
import { errorMessage } from "@/lib/format";
import { detectDelimiter, streamCsv } from "./stream-csv";

/** Rows of each kind sent to the page; the downloads hold every row. */
const DIFF_ROWS_PER_KIND = 500;

export interface CompareRequest extends CompareOptions {
  fileA: File;
  fileB: File;
  bom: boolean;
}

export type CompareResponse =
  | { type: "progress"; fraction: number }
  | {
      type: "done";
      onlyA: Blob;
      onlyB: Blob;
      changed: Blob | null;
      stats: CompareStats;
      columnCount: number | null;
      /** Column names of the diff (union of both headers), or null without a header row. */
      header: string[] | null;
      /** First rows of each kind of difference, for the on-screen table. */
      diff: DiffRow[];
      /** Without a key: an id-like column that would turn removed + added pairs into changes. */
      suggestedKey: number | null;
    }
  | { type: "error"; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: CompareResponse): void {
  ctx.postMessage(message);
}

async function readAllRows(
  file: File,
  onProgress: (fraction: number) => void,
): Promise<string[][]> {
  const rows: string[][] = [];
  await streamCsv(file, (chunk) => {
    rows.push(...chunk.data);
    onProgress(Math.min(chunk.meta.cursor, file.size) / Math.max(file.size, 1));
  });
  return rows;
}

function toCsvBlob(
  header: string[] | null,
  rows: string[][],
  delimiter: string,
  bom: boolean,
): Blob {
  const parts: BlobPart[] = bom ? [UTF8_BOM] : [];
  const body = header ? [header, ...rows] : rows;
  if (body.length > 0) parts.push(Papa.unparse(body, { delimiter }));
  return new Blob(parts, { type: "text/csv;charset=utf-8" });
}

async function compare(request: CompareRequest): Promise<void> {
  const { fileA, fileB, hasHeader, keyColumns, skipEmpty, bom } = request;
  if (!fileA || !fileB) throw new Error("Choose two CSV files to compare.");

  const delimiter = await detectDelimiter(fileA);
  const rowsA = await readAllRows(fileA, (f) => post({ type: "progress", fraction: f * 0.45 }));
  const rowsB = await readAllRows(fileB, (f) =>
    post({ type: "progress", fraction: 0.45 + f * 0.45 }),
  );

  post({ type: "progress", fraction: 0.95 });
  const result = compareRows(rowsA, rowsB, { hasHeader, keyColumns, skipEmpty });

  const changed =
    result.changedA.length === 0
      ? null
      : toCsvBlob(
          result.header ? ["source", ...result.header] : null,
          [
            ...result.changedA.map((row) => ["file_a", ...row]),
            ...result.changedB.map((row) => ["file_b", ...row]),
          ],
          delimiter,
          bom,
        );

  post({
    type: "done",
    onlyA: toCsvBlob(result.header, result.onlyA, delimiter, bom),
    onlyB: toCsvBlob(result.header, result.onlyB, delimiter, bom),
    changed,
    stats: result.stats,
    columnCount: result.header?.length ?? null,
    header: result.header,
    diff: diffRows(result, DIFF_ROWS_PER_KIND),
    suggestedKey:
      hasHeader &&
      keyColumns.length === 0 &&
      result.stats.onlyA > 0 &&
      result.stats.onlyB > 0 &&
      rowsA[0]
        ? suggestKeyColumn(
            rowsA[0],
            rowsA.slice(1).filter((row) => row.some((cell) => cell.trim() !== "")),
          )
        : null,
  });
}

ctx.onmessage = (event: MessageEvent<CompareRequest>) => {
  compare(event.data).catch((error: unknown) =>
    post({ type: "error", message: errorMessage(error) }),
  );
};
