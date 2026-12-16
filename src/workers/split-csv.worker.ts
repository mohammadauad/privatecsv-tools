/// <reference lib="webworker" />
import { CsvSplitter, type SplitOptions } from "@/lib/csv/splitter";
import { errorMessage } from "@/lib/format";
import { detectDelimiter, streamCsv } from "./stream-csv";

export interface SplitRequest extends Omit<SplitOptions, "delimiter"> {
  file: File;
}

export type SplitResponse =
  | { type: "progress"; fraction: number; rowsRead: number }
  | { type: "part"; index: number; rowCount: number; blob: Blob }
  | { type: "done"; partCount: number; dataRows: number }
  | { type: "error"; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: SplitResponse): void {
  ctx.postMessage(message);
}

async function split({ file, ...options }: SplitRequest): Promise<void> {
  const delimiter = await detectDelimiter(file);
  const splitter = new CsvSplitter({ ...options, delimiter }, (part) => {
    post({
      type: "part",
      index: part.index,
      rowCount: part.rowCount,
      blob: new Blob([part.csv], { type: "text/csv;charset=utf-8" }),
    });
  });

  let rowsRead = 0;
  await streamCsv(
    file,
    (chunk) => {
      splitter.push(chunk.data);
      rowsRead += chunk.data.length;
      const fraction = file.size > 0 ? Math.min(chunk.meta.cursor / file.size, 1) : 1;
      post({ type: "progress", fraction, rowsRead });
    },
    { delimiter },
  );
  const dataRows = options.repeatHeader ? Math.max(rowsRead - 1, 0) : rowsRead;
  post({ type: "done", partCount: splitter.finish(), dataRows });
}

ctx.onmessage = (event: MessageEvent<SplitRequest>) => {
  split(event.data).catch((error: unknown) =>
    post({ type: "error", message: errorMessage(error) }),
  );
};
