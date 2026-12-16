/// <reference lib="webworker" />
import { errorMessage } from "@/lib/format";
import { CsvJsonWriter, type CsvToJsonOptions } from "@/lib/json/csv-to-json";
import type { ConvertRequest, ConvertResponse } from "./protocol";
import { streamCsv } from "./stream-csv";

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: ConvertResponse): void {
  ctx.postMessage(message);
}

async function convert({ file, ...options }: ConvertRequest<CsvToJsonOptions>): Promise<void> {
  const writer = new CsvJsonWriter(options);
  // Each chunk becomes its own Blob so the browser can release (or spill to disk) the string data.
  const parts: Blob[] = [new Blob([writer.start()])];
  await streamCsv(file, (chunk) => {
    const text = writer.push(chunk.data);
    if (text) parts.push(new Blob([text]));
    post({
      type: "progress",
      fraction: file.size > 0 ? Math.min(chunk.meta.cursor / file.size, 1) : 1,
    });
  });
  parts.push(new Blob([writer.finish()]));

  const type = options.format === "lines" ? "application/x-ndjson" : "application/json";
  post({
    type: "done",
    blob: new Blob(parts, { type: `${type};charset=utf-8` }),
    rowCount: writer.rowCount,
    columns: writer.columns,
    notes: [],
  });
}

ctx.onmessage = (event: MessageEvent<ConvertRequest<CsvToJsonOptions>>) => {
  convert(event.data).catch((error: unknown) =>
    post({ type: "error", message: errorMessage(error) }),
  );
};
