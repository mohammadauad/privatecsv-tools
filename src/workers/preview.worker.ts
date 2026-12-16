/// <reference lib="webworker" />
import * as XLSX from "xlsx";
import { errorMessage, formatBytes } from "@/lib/format";
import {
  previewCsv,
  previewJson,
  previewSheet,
  previewXml,
  PREVIEW_ROWS,
  type FilePreview,
} from "@/lib/preview";
import { detectXmlEncoding } from "@/lib/xml/encoding";
import { readJsonTable } from "./json-input";
import { readWorkbook } from "./workbook";

export type PreviewRequest =
  | { kind: "csv"; file: File }
  | { kind: "excel"; file: File; sheet: string }
  | { kind: "xml"; file: File; recordTag: string }
  | { kind: "json"; file: File };

export type PreviewResponse =
  ({ type: "preview" } & FilePreview) | { type: "error"; message: string };

const CSV_SAMPLE_BYTES = 1_000_000;
const XML_SAMPLE_BYTES = 2_000_000;
/** JSON cannot be read partially, so larger files are not previewed (they still convert). */
export const JSON_PREVIEW_MAX_BYTES = 50_000_000;

const ctx = self as unknown as DedicatedWorkerGlobalScope;

async function previewExcel(file: File, sheet: string): Promise<FilePreview> {
  const workbook = readWorkbook(await file.arrayBuffer(), {
    sheets: sheet,
    sheetRows: PREVIEW_ROWS + 1,
    dense: true,
  });
  const worksheet = workbook.Sheets[sheet];
  if (!worksheet) throw new Error(`Sheet "${sheet}" was not found.`);
  const rows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    raw: false,
    defval: "",
    blankrows: false,
  });
  // With sheetRows, !ref is cut to the rows read and !fullref keeps the sheet's real range.
  const range = worksheet["!fullref"] ?? worksheet["!ref"];
  const bounds = range ? XLSX.utils.decode_range(range) : null;
  const total = bounds ? bounds.e.r - bounds.s.r + 1 : rows.length;
  return previewSheet(rows, Math.max(total, rows.length), sheet, workbook.SheetNames.length);
}

async function preview(request: PreviewRequest): Promise<FilePreview> {
  const { file } = request;
  switch (request.kind) {
    case "csv":
      return previewCsv(
        new Uint8Array(await file.slice(0, CSV_SAMPLE_BYTES).arrayBuffer()),
        file.size,
      );
    case "excel":
      return previewExcel(file, request.sheet);
    case "xml": {
      const head = new Uint8Array(await file.slice(0, 256).arrayBuffer());
      const encoding = detectXmlEncoding(head);
      const sample = await file.slice(0, XML_SAMPLE_BYTES).arrayBuffer();
      return previewXml(new TextDecoder(encoding).decode(sample), {
        recordTag: request.recordTag,
        encoding,
        fileSize: file.size,
        sampleBytes: sample.byteLength,
      });
    }
    case "json": {
      if (file.size > JSON_PREVIEW_MAX_BYTES) {
        throw new Error(
          `JSON files over ${formatBytes(JSON_PREVIEW_MAX_BYTES)} are not previewed, because the whole file has to be read to show it. The conversion still works.`,
        );
      }
      const table = await readJsonTable(file);
      return previewJson(table, table.recordsPath);
    }
  }
}

ctx.onmessage = (event: MessageEvent<PreviewRequest>) => {
  preview(event.data)
    .then((result) => ctx.postMessage({ type: "preview", ...result } satisfies PreviewResponse))
    .catch((error: unknown) =>
      ctx.postMessage({ type: "error", message: errorMessage(error) } satisfies PreviewResponse),
    );
};
