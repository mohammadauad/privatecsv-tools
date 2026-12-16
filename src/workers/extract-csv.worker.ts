/// <reference lib="webworker" />
import Papa from "papaparse";
import { UTF8_BOM } from "@/lib/csv/bom";
import { ColumnExtractor, type ExtractOptions, type ExtractStats } from "@/lib/csv/extractor";
import { errorMessage } from "@/lib/format";
import { detectDelimiter, streamCsv } from "./stream-csv";

export interface ExtractRequest extends ExtractOptions {
  file: File;
  /** Start the output with a UTF-8 byte order mark for Excel. */
  bom: boolean;
}

export type ExtractResponse =
  | { type: "progress"; fraction: number; rowsRead: number }
  | ({ type: "done"; blob: Blob } & ExtractStats)
  | { type: "error"; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: ExtractResponse): void {
  ctx.postMessage(message);
}

async function extract({ file, bom, ...options }: ExtractRequest): Promise<void> {
  const delimiter = await detectDelimiter(file);
  const extractor = new ColumnExtractor(options);

  // Each chunk becomes its own Blob so the browser can release (or spill to disk) the string data.
  const parts: Blob[] = bom ? [new Blob([UTF8_BOM])] : [];
  let wroteAny = false;

  await streamCsv(
    file,
    (chunk) => {
      const rows = extractor.push(chunk.data);
      if (rows.length > 0) {
        const text = Papa.unparse(rows, { delimiter });
        parts.push(new Blob([(wroteAny ? "\r\n" : "") + text]));
        wroteAny = true;
      }
      const fraction = file.size > 0 ? Math.min(chunk.meta.cursor, file.size) / file.size : 1;
      post({ type: "progress", fraction, rowsRead: extractor.stats.rowsRead });
    },
    { delimiter },
  );

  post({
    type: "done",
    blob: new Blob(parts, { type: "text/csv;charset=utf-8" }),
    ...extractor.stats,
  });
}

ctx.onmessage = (event: MessageEvent<ExtractRequest>) => {
  extract(event.data).catch((error: unknown) =>
    post({ type: "error", message: errorMessage(error) }),
  );
};
