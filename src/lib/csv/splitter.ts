import Papa from "papaparse";
import { UTF8_BOM } from "./bom";

export interface SplitOptions {
  /** Maximum number of data rows per output file (header excluded). */
  rowsPerFile?: number;
  /** Maximum size of an output file in bytes, header and BOM included. */
  maxBytes?: number;
  /** Treat the first row as a header and repeat it in every part. */
  repeatHeader: boolean;
  /** Delimiter used in the output files. Defaults to a comma. */
  delimiter?: string;
  /** Start every part with a UTF-8 byte order mark so Excel detects the encoding. */
  bom?: boolean;
}

export interface SplitPart {
  index: number;
  rowCount: number;
  csv: string;
}

const LINE_BREAK = "\r\n";

/** Number of bytes `text` takes once encoded as UTF-8. */
export function utf8Length(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code < 0xdc00 && i + 1 < text.length) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

function isPositiveInteger(value: number | undefined): boolean {
  return value === undefined || (Number.isInteger(value) && value >= 1);
}

/**
 * Incremental CSV splitter. Feed it parsed rows chunk by chunk so that only one
 * output part is held in memory at a time, which keeps very large inputs viable.
 * A part ends when it reaches `rowsPerFile` rows or when the next row would make it larger than
 * `maxBytes`. A single row larger than `maxBytes` still gets a part of its own.
 */
export class CsvSplitter {
  private header: string | null = null;
  private headerSeen = false;
  private lines: string[] = [];
  private linesBytes = 0;
  private partCount = 0;
  /** Bytes every part starts with: the BOM and the header line. */
  private fixedBytes: number;

  constructor(
    private readonly options: SplitOptions,
    private readonly onPart: (part: SplitPart) => void,
  ) {
    const { rowsPerFile, maxBytes } = options;
    if (rowsPerFile === undefined && maxBytes === undefined) {
      throw new RangeError("Either rowsPerFile or maxBytes is required");
    }
    if (!isPositiveInteger(rowsPerFile)) {
      throw new RangeError("rowsPerFile must be a positive integer");
    }
    if (!isPositiveInteger(maxBytes)) {
      throw new RangeError("maxBytes must be a positive integer");
    }
    this.fixedBytes = options.bom ? utf8Length(UTF8_BOM) : 0;
  }

  push(rows: string[][]): void {
    const { rowsPerFile, maxBytes, repeatHeader } = this.options;
    for (const row of rows) {
      const line = Papa.unparse([row], { delimiter: this.options.delimiter ?? "," });
      if (repeatHeader && !this.headerSeen) {
        this.headerSeen = true;
        this.header = line;
        this.fixedBytes += utf8Length(line) + LINE_BREAK.length;
        continue;
      }
      const lineBytes = utf8Length(line);
      if (maxBytes !== undefined && this.lines.length > 0 && this.sizeWith(lineBytes) > maxBytes) {
        this.emit();
      }
      this.lines.push(line);
      this.linesBytes += lineBytes;
      if (this.lines.length === rowsPerFile) this.emit();
    }
  }

  /** Flushes the remaining rows and returns the total number of parts emitted. */
  finish(): number {
    if (this.lines.length > 0) {
      this.emit();
    }
    return this.partCount;
  }

  /** Size in bytes of the current part if a line of `lineBytes` bytes were added to it. */
  private sizeWith(lineBytes: number): number {
    const lineCount = this.lines.length + 1;
    return this.fixedBytes + this.linesBytes + lineBytes + LINE_BREAK.length * (lineCount - 1);
  }

  private emit(): void {
    const lines = this.header === null ? this.lines : [this.header, ...this.lines];
    this.partCount += 1;
    this.onPart({
      index: this.partCount,
      rowCount: this.lines.length,
      csv: (this.options.bom ? UTF8_BOM : "") + lines.join(LINE_BREAK),
    });
    this.lines = [];
    this.linesBytes = 0;
  }
}
