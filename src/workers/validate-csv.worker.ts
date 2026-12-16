/// <reference lib="webworker" />
import Papa from "papaparse";
import { UTF8_BOM } from "@/lib/csv/bom";
import { decodeForRepair, ENCODING_NAMES, type RepairEncoding } from "@/lib/csv/encoding";
import { CsvRepairer, type RepairStats } from "@/lib/csv/repair";
import { CsvValidator, type ValidationReport } from "@/lib/csv/validator";
import { errorMessage } from "@/lib/format";
import { detectDelimiter, detectEncoding, streamCsv } from "./stream-csv";

export interface ValidateRequest {
  file: File;
  hasHeader: boolean;
  /** Also write the rows without structural errors and the other rows to two separate files. */
  separate?: boolean;
  /** Write a repaired copy instead of validating (see `CsvRepairer`). */
  repair?: boolean;
}

export interface SeparatedRows {
  valid: Blob;
  invalid: Blob;
  validRows: number;
  invalidRows: number;
}

export type ValidateResponse =
  | { type: "progress"; fraction: number }
  | {
      type: "done";
      report: ValidationReport;
      delimiter: string;
      linebreak: string;
      separated: SeparatedRows | null;
    }
  | {
      type: "repaired";
      blob: Blob;
      stats: RepairStats;
      /** How the file was read: "utf-8" means nothing was converted. */
      encoding: RepairEncoding | string;
      rows: number;
    }
  | { type: "error"; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: ValidateResponse): void {
  ctx.postMessage(message);
}

/** Collects rows as CSV text in blob-sized pieces, one piece per parsed chunk. */
class CsvOutput {
  private readonly parts: string[] = [];
  private pending: string[][] = [];
  rows = 0;

  constructor(private readonly delimiter: string) {}

  add(row: string[], counts = true): void {
    this.pending.push(row);
    if (counts) this.rows += 1;
  }

  flush(): void {
    if (this.pending.length === 0) return;
    const text = Papa.unparse(this.pending, { delimiter: this.delimiter, newline: "\r\n" });
    this.parts.push(this.parts.length > 0 ? `\r\n${text}` : text);
    this.pending = [];
  }

  blob(bom: boolean): Blob {
    this.flush();
    return new Blob(bom ? [UTF8_BOM, ...this.parts] : this.parts, {
      type: "text/csv;charset=utf-8",
    });
  }
}

/**
 * Rewrites the file as clean UTF-8: read in its real encoding (Windows-1252 from older Excel is
 * converted), empty rows removed, header fixed, short rows padded. Delimiter and BOM are kept.
 */
async function repair({ file, hasHeader }: ValidateRequest): Promise<void> {
  const head = new Uint8Array(await file.slice(0, 3).arrayBuffer());
  const hasBom = head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf;
  const detected = await detectEncoding(file);
  // UTF-16 is read as it is; anything else is decoded whole so stray non-UTF-8 bytes anywhere in
  // the file are read as Windows-1252 instead of becoming replacement characters.
  let source: File = file;
  let encoding: RepairEncoding | string = ENCODING_NAMES[detected];
  if (detected === "utf-8" || detected === "windows-1252") {
    const decoded = decodeForRepair(new Uint8Array(await file.arrayBuffer()));
    source = new File([decoded.text], file.name, { type: "text/csv" });
    encoding = decoded.encoding;
  }
  const readAs = source === file ? detected : "utf-8";
  const delimiter = await detectDelimiter(source, readAs);
  const repairer = new CsvRepairer(hasHeader);
  const output = new CsvOutput(delimiter);
  await streamCsv(
    source,
    (chunk) => {
      const brokenQuotes = new Set(
        chunk.errors
          .filter((error) => error.type === "Quotes" && error.row !== undefined)
          .map((error) => error.row!),
      );
      for (const row of repairer.push(chunk.data, brokenQuotes)) output.add(row);
      output.flush();
      post({
        type: "progress",
        fraction: file.size > 0 ? Math.min(chunk.meta.cursor / file.size, 1) : 1,
      });
    },
    { skipEmptyLines: false, delimiter, encoding: readAs },
  );
  post({
    type: "repaired",
    blob: output.blob(hasBom),
    stats: repairer.result(),
    encoding,
    rows: Math.max(0, output.rows - (hasHeader ? 1 : 0)),
  });
}

async function validate({ file, hasHeader, separate = false }: ValidateRequest): Promise<void> {
  const delimiter = await detectDelimiter(file, "utf-8");
  const head = new Uint8Array(await file.slice(0, 3).arrayBuffer());
  const hasBom = head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf;
  const outputs = separate
    ? { valid: new CsvOutput(delimiter), invalid: new CsvOutput(delimiter), bom: false }
    : null;
  let linebreak = "\n";
  let first = true;

  const validator = new CsvValidator(
    hasHeader,
    500,
    outputs
      ? (row, _rowNumber, role) => {
          if (role === "header") {
            outputs.bom = row[0]?.startsWith(UTF8_BOM) ?? false;
            const header = [row[0]?.replace(/^\uFEFF/, "") ?? "", ...row.slice(1)];
            outputs.valid.add(header, false);
            outputs.invalid.add(header, false);
          } else {
            outputs[role].add(row);
          }
        }
      : undefined,
  );

  await streamCsv(
    file,
    (chunk) => {
      if (first) {
        linebreak = chunk.meta.linebreak || linebreak;
        first = false;
        // PapaParse drops the BOM when it reads a File; put it back so it is reported and kept.
        const firstRow = chunk.data[0];
        if (hasBom && firstRow?.[0] !== undefined && !firstRow[0].startsWith(UTF8_BOM)) {
          firstRow[0] = UTF8_BOM + firstRow[0];
        }
      }
      validator.push(chunk.data, chunk.errors);
      outputs?.valid.flush();
      outputs?.invalid.flush();
      post({
        type: "progress",
        fraction: file.size > 0 ? Math.min(chunk.meta.cursor / file.size, 1) : 1,
      });
    },
    // Read as UTF-8 on purpose: the validator reports text that is not valid UTF-8.
    { skipEmptyLines: false, delimiter, encoding: "utf-8" },
  );

  post({
    type: "done",
    report: validator.finish(),
    delimiter,
    linebreak,
    separated: outputs && {
      valid: outputs.valid.blob(outputs.bom),
      invalid: outputs.invalid.blob(outputs.bom),
      validRows: outputs.valid.rows,
      invalidRows: outputs.invalid.rows,
    },
  });
}

ctx.onmessage = (event: MessageEvent<ValidateRequest>) => {
  (event.data.repair ? repair(event.data) : validate(event.data)).catch((error: unknown) =>
    post({ type: "error", message: errorMessage(error) }),
  );
};
