/// <reference lib="webworker" />
import { errorMessage } from "@/lib/format";
import {
  buildPdf,
  needsUnicodeFont,
  PDF_CELL_CHARS,
  PDF_MAX_ROWS,
  unsupportedCharacters,
  type CsvToPdfOptions,
  type UnicodeFonts,
} from "@/lib/pdf/csv-to-pdf";
import type { ConvertRequest, ConvertResponse } from "./protocol";
import { streamCsv } from "./stream-csv";

export type { CsvToPdfOptions };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: ConvertResponse): void {
  ctx.postMessage(message);
}

class RowLimitReached extends Error {}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** Loaded from the site itself, only when the text goes beyond Latin-1. */
async function loadFonts(): Promise<UnicodeFonts> {
  const load = async (name: string) => {
    const response = await fetch(`/fonts/${name}`);
    if (!response.ok) throw new Error(`Could not load the font ${name} (${response.status}).`);
    return toBase64(await response.arrayBuffer());
  };
  const [regular, bold] = await Promise.all([
    load("LiberationSans-Regular.ttf"),
    load("LiberationSans-Bold.ttf"),
  ]);
  return { regular, bold };
}

async function convert({ file, ...options }: ConvertRequest<CsvToPdfOptions>): Promise<void> {
  const limit = PDF_MAX_ROWS + (options.hasHeader ? 1 : 0);
  const rows: string[][] = [];
  let truncated = false;
  try {
    await streamCsv(file, (chunk) => {
      const room = limit - rows.length;
      rows.push(...(chunk.data.length > room ? chunk.data.slice(0, room) : chunk.data));
      post({
        type: "progress",
        fraction: 0.2 * (file.size > 0 ? Math.min(chunk.meta.cursor / file.size, 1) : 1),
      });
      if (rows.length >= limit && (chunk.data.length > room || chunk.meta.cursor < file.size)) {
        throw new RowLimitReached();
      }
    });
  } catch (error) {
    if (!(error instanceof RowLimitReached)) throw error;
    truncated = true;
  }
  if (rows.length === 0) throw new Error("This file has no rows to put in a PDF.");

  const notes: string[] = [];
  const fonts = needsUnicodeFont(rows) ? await loadFonts() : null;
  if (fonts && unsupportedCharacters(rows)) {
    notes.push(
      "Some characters (for example Chinese, Japanese, Arabic or Hebrew) are not supported yet and are missing from the PDF. Latin, Greek and Cyrillic text is fine.",
    );
  }
  if (truncated) {
    notes.push(
      `The PDF holds the first ${PDF_MAX_ROWS.toLocaleString("en-US")} rows. Split the file with the CSV splitter to turn the rest into PDFs too.`,
    );
  }
  if (rows.some((row) => row.some((cell) => cell.length > PDF_CELL_CHARS))) {
    notes.push(
      `Cells longer than ${PDF_CELL_CHARS.toLocaleString("en-US")} characters are shortened.`,
    );
  }

  const result = buildPdf(rows, options, fonts, (fraction) =>
    post({ type: "progress", fraction: 0.2 + 0.8 * fraction }),
  );
  notes.unshift(
    `${result.pages.toLocaleString("en-US")} ${result.pages === 1 ? "page" : "pages"}, ${result.orientation}, ${result.fontSize} pt text.`,
  );
  post({
    type: "done",
    blob: new Blob([result.pdf], { type: "application/pdf" }),
    rowCount: rows.length - (options.hasHeader ? 1 : 0),
    columns: result.columns,
    notes,
  });
}

ctx.onmessage = (event: MessageEvent<ConvertRequest<CsvToPdfOptions>>) => {
  convert(event.data).catch((error: unknown) =>
    post({ type: "error", message: errorMessage(error) }),
  );
};
