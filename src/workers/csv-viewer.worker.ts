/// <reference lib="webworker" />
import Papa from "papaparse";
import { UTF8_BOM } from "@/lib/csv/bom";
import { ENCODING_NAMES } from "@/lib/csv/encoding";
import { CsvTable, type ViewPage, type ViewQuery } from "@/lib/csv/viewer";
import { errorMessage } from "@/lib/format";
import { detectDelimiter, detectEncoding, streamCsv } from "./stream-csv";

/** Rows kept in memory. Larger files show their first rows and say so. */
export const VIEWER_MAX_ROWS = 1_000_000;

export type ViewerRequest =
  | { type: "load"; file: File }
  | { type: "page"; id: number; query: ViewQuery; offset: number; limit: number }
  | {
      type: "export";
      query: ViewQuery;
      bom: boolean;
      /** Column indexes to keep, in order; null keeps every column. */
      columns: number[] | null;
      format: "csv" | "xlsx";
    };

export type ViewerResponse =
  | { type: "progress"; fraction: number; rowsRead: number }
  | {
      type: "loaded";
      rowCount: number;
      columnCount: number;
      delimiter: string;
      encoding: string;
      truncated: boolean;
      /** Set for Parquet files: the CSV-only facts (delimiter, encoding) do not apply. */
      parquet?: { codec: string; rowGroups: number; totalRows: number };
    }
  | ({ type: "page"; id: number } & ViewPage)
  | { type: "exported"; blob: Blob; rowCount: number }
  | { type: "error"; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let table = new CsvTable();
let delimiter = ",";

function post(message: ViewerResponse): void {
  ctx.postMessage(message);
}

class RowLimitReached extends Error {}

/** Parquet rows read per step, so progress shows on large files. */
const PARQUET_CHUNK_ROWS = 50_000;

function isParquetName(name: string): boolean {
  return /\.(parquet|parq|pq)$/i.test(name);
}

async function loadParquet(file: File): Promise<void> {
  // Loaded on demand, so CSV files never download the Parquet libraries.
  const { parquetInfo, readParquetRows } = await import("@/lib/parquet/parquet");
  const buffer = await file.arrayBuffer();
  const info = parquetInfo(buffer);
  delimiter = ",";
  table.add([info.columns]);
  const end = Math.min(info.rows, VIEWER_MAX_ROWS - 1);
  for (let start = 0; start < end; start += PARQUET_CHUNK_ROWS) {
    table.add(await readParquetRows(buffer, start, Math.min(start + PARQUET_CHUNK_ROWS, end)));
    post({
      type: "progress",
      fraction: end > 0 ? Math.min(1, (start + PARQUET_CHUNK_ROWS) / end) : 1,
      rowsRead: table.rows.length - 1,
    });
  }
  post({
    type: "loaded",
    rowCount: table.rows.length,
    columnCount: table.width,
    delimiter,
    encoding: "UTF-8",
    truncated: info.rows > end,
    parquet: { codec: info.codec.toLowerCase(), rowGroups: info.rowGroups, totalRows: info.rows },
  });
}

async function load(file: File): Promise<void> {
  table = new CsvTable();
  if (isParquetName(file.name)) return loadParquet(file);
  const encoding = await detectEncoding(file);
  delimiter = await detectDelimiter(file, encoding);
  let truncated = false;
  try {
    await streamCsv(
      file,
      (chunk) => {
        const room = VIEWER_MAX_ROWS - table.rows.length;
        table.add(chunk.data.length > room ? chunk.data.slice(0, room) : chunk.data);
        post({
          type: "progress",
          fraction: file.size > 0 ? Math.min(chunk.meta.cursor / file.size, 1) : 1,
          rowsRead: table.rows.length,
        });
        if (chunk.data.length >= room && chunk.meta.cursor < file.size) {
          throw new RowLimitReached();
        }
      },
      { delimiter, encoding },
    );
  } catch (error) {
    if (!(error instanceof RowLimitReached)) throw error;
    truncated = true;
  }
  post({
    type: "loaded",
    rowCount: table.rows.length,
    columnCount: table.width,
    delimiter,
    encoding: ENCODING_NAMES[encoding],
    truncated,
  });
}

async function exportRows(request: Extract<ViewerRequest, { type: "export" }>): Promise<void> {
  const { query, bom, columns, format } = request;
  const rows = table.exportRows(query, columns);
  const rowCount = rows.length - (query.hasHeader && rows.length > 0 ? 1 : 0);
  if (format === "xlsx") {
    // Loaded on demand: SheetJS is only downloaded when someone exports to Excel.
    const [{ writeXlsx }, { inferValue }] = await Promise.all([
      import("./workbook"),
      import("@/lib/values"),
    ]);
    const cells = rows.map((row, r) =>
      row.map((cell) =>
        cell === "" ? null : query.hasHeader && r === 0 ? cell : inferValue(cell),
      ),
    );
    post({ type: "exported", blob: writeXlsx(cells, "Rows").blob, rowCount });
    return;
  }
  const csv = Papa.unparse(rows, { delimiter });
  post({
    type: "exported",
    blob: new Blob([bom ? UTF8_BOM : "", csv], { type: "text/csv;charset=utf-8" }),
    rowCount,
  });
}

ctx.onmessage = (event: MessageEvent<ViewerRequest>) => {
  const request = event.data;
  try {
    switch (request.type) {
      case "load":
        load(request.file).catch((error: unknown) =>
          post({ type: "error", message: errorMessage(error) }),
        );
        break;
      case "page":
        post({
          type: "page",
          id: request.id,
          ...table.page(request.query, request.offset, request.limit),
        });
        break;
      case "export":
        exportRows(request).catch((error: unknown) =>
          post({ type: "error", message: errorMessage(error) }),
        );
        break;
    }
  } catch (error) {
    post({ type: "error", message: errorMessage(error) });
  }
};
