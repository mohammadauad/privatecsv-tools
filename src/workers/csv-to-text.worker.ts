/// <reference lib="webworker" />
import { errorMessage } from "@/lib/format";
import { headerAndBody } from "@/lib/table/common";
import { toHtmlTable, type HtmlOptions } from "@/lib/table/html";
import { toMarkdown, type MarkdownOptions } from "@/lib/table/markdown";
import { rowsToTsv, type TsvSpecialChars } from "@/lib/table/tsv";
import type { ConvertRequest, ConvertResponse } from "./protocol";
import { streamCsv } from "./stream-csv";

/** Markdown and HTML tables are for reading: more rows make pages no editor or browser handles well. */
export const TEXT_TABLE_MAX_ROWS = 100_000;

export type CsvToTextOptions =
  | { format: "tsv"; special: TsvSpecialChars }
  | ({ format: "markdown" } & MarkdownOptions)
  | ({ format: "html" } & HtmlOptions);

const TYPES = {
  tsv: "text/tab-separated-values",
  markdown: "text/markdown",
  html: "text/html",
} as const;

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: ConvertResponse): void {
  ctx.postMessage(message);
}

class RowLimitReached extends Error {}

async function convert({ file, ...options }: ConvertRequest<CsvToTextOptions>): Promise<void> {
  const notes: string[] = [];
  const parts: string[] = [];
  const kept: string[][] = [];
  let rowCount = 0;
  try {
    await streamCsv(file, (chunk) => {
      if (options.format === "tsv") {
        // TSV streams straight through, whatever the size.
        if (chunk.data.length > 0) {
          parts.push((rowCount > 0 ? "\r\n" : "") + rowsToTsv(chunk.data, options.special));
        }
        if (rowCount === 0 && chunk.data[0]) kept.push(chunk.data[0]);
        rowCount += chunk.data.length;
      } else {
        const room = TEXT_TABLE_MAX_ROWS + 1 - kept.length;
        kept.push(...chunk.data.slice(0, room));
        rowCount = kept.length;
        if (
          chunk.data.length > room ||
          (kept.length >= TEXT_TABLE_MAX_ROWS + 1 && chunk.meta.cursor < file.size)
        ) {
          throw new RowLimitReached();
        }
      }
      post({
        type: "progress",
        fraction: file.size > 0 ? Math.min(chunk.meta.cursor / file.size, 1) : 1,
      });
    });
  } catch (error) {
    if (!(error instanceof RowLimitReached)) throw error;
    notes.push(
      `The table holds the first ${TEXT_TABLE_MAX_ROWS.toLocaleString("en-US")} rows. Split the file with the CSV splitter to convert the rest.`,
    );
  }
  if (rowCount === 0) throw new Error("This file has no rows.");

  let text: string;
  let columns: string[];
  if (options.format === "tsv") {
    text = parts.join("") + "\r\n";
    columns = kept[0] ?? [];
  } else {
    columns = headerAndBody(kept.slice(0, 1), options.hasHeader).header;
    text = options.format === "markdown" ? toMarkdown(kept, options) : toHtmlTable(kept, options);
  }
  const hasHeader = options.format === "tsv" || options.hasHeader;
  post({
    type: "done",
    blob: new Blob([text], { type: `${TYPES[options.format]};charset=utf-8` }),
    rowCount: Math.max(0, rowCount - (hasHeader ? 1 : 0)),
    columns,
    notes,
  });
}

ctx.onmessage = (event: MessageEvent<ConvertRequest<CsvToTextOptions>>) => {
  convert(event.data).catch((error: unknown) =>
    post({ type: "error", message: errorMessage(error) }),
  );
};
