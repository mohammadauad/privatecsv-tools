/// <reference lib="webworker" />
import Papa from "papaparse";
import { guessDelimiter } from "@/lib/csv/delimiter";
import { decodeCsv, detectCsvEncoding } from "@/lib/csv/encoding";
import { errorMessage, formatBytes } from "@/lib/format";
import { rowsToParquet, type CsvToParquetOptions } from "@/lib/parquet/parquet";
import type { ConvertRequest, ConvertResponse } from "./protocol";

export type { CsvToParquetOptions };

/** The whole table is held in memory to type each column, so very large files are refused. */
const MAX_BYTES = 200_000_000;

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: ConvertResponse): void {
  ctx.postMessage(message);
}

async function convert({ file, ...options }: ConvertRequest<CsvToParquetOptions>): Promise<void> {
  if (file.size > MAX_BYTES)
    throw new Error(
      `This file is ${formatBytes(file.size)}. CSV files up to ${formatBytes(MAX_BYTES)} are converted to Parquet here; split it first.`,
    );
  const bytes = new Uint8Array(await file.arrayBuffer());
  const text = decodeCsv(bytes, detectCsvEncoding(bytes, false));
  post({ type: "progress", fraction: 0.2 });
  const [header, ...body] = Papa.parse<string[]>(text, {
    delimiter: guessDelimiter(text.slice(0, 64 * 1024), text.length > 64 * 1024),
    skipEmptyLines: "greedy",
  }).data;
  if (!header) throw new Error("The CSV file is empty.");
  post({ type: "progress", fraction: 0.5 });
  const result = rowsToParquet(header, body, options);
  const typed = result.columns.filter((c) => c.type !== "STRING");
  post({
    type: "done",
    blob: new Blob([result.buffer], { type: "application/vnd.apache.parquet" }),
    rowCount: body.length,
    columns: result.columns.map((c) => c.name),
    notes: [
      typed.length
        ? `Column types: ${result.columns.map((c) => `${c.name} ${c.type === "STRING" ? "text" : c.type.toLowerCase()}`).join(", ")}.`
        : "Every column is stored as text.",
    ],
  });
}

ctx.onmessage = (event: MessageEvent<ConvertRequest<CsvToParquetOptions>>) => {
  convert(event.data).catch((error: unknown) =>
    post({ type: "error", message: errorMessage(error) }),
  );
};
