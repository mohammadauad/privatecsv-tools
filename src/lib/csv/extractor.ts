const SAMPLE_LENGTH = 24;

/**
 * Names shown in the column picker: the header names, or "Column N" with a sample value when the
 * file has no header row.
 */
export function columnLabels(firstRow: string[], hasHeader: boolean): string[] {
  return firstRow.map((raw, i) => {
    const value = (i === 0 ? raw.replace(/^\uFEFF/, "") : raw).trim();
    if (hasHeader) return value || `Column ${i + 1}`;
    if (!value) return `Column ${i + 1}`;
    const sample = value.length > SAMPLE_LENGTH ? `${value.slice(0, SAMPLE_LENGTH - 1)}…` : value;
    return `Column ${i + 1} (${sample})`;
  });
}

export interface ExtractOptions {
  /** Indexes of the columns to keep, in output order. */
  columns: number[];
  hasHeader: boolean;
  /** Drop rows whose extracted cells repeat an earlier row. */
  removeDuplicates: boolean;
  /** Drop rows whose extracted cells are all empty. */
  removeEmpty: boolean;
}

export interface ExtractStats {
  rowsRead: number;
  rowsWritten: number;
  duplicatesRemoved: number;
  emptyRemoved: number;
}

/** Keeps the chosen columns of each row, streaming: feed parsed chunks with `push`. */
export class ColumnExtractor {
  private readonly seen = new Set<string>();
  private headerPending: boolean;
  readonly stats: ExtractStats = {
    rowsRead: 0,
    rowsWritten: 0,
    duplicatesRemoved: 0,
    emptyRemoved: 0,
  };

  constructor(private readonly options: ExtractOptions) {
    if (options.columns.length === 0) throw new Error("Choose at least one column to extract.");
    this.headerPending = options.hasHeader;
  }

  /** Returns the output rows for this chunk; the header row, if any, is the first one returned. */
  push(rows: string[][]): string[][] {
    const out: string[][] = [];
    for (const row of rows) {
      if (this.headerPending) {
        this.headerPending = false;
        out.push(
          this.options.columns.map((index) =>
            index === 0 ? (row[0] ?? "").replace(/^\uFEFF/, "") : (row[index] ?? ""),
          ),
        );
        continue;
      }
      const picked = this.options.columns.map((index) => row[index] ?? "");
      this.stats.rowsRead += 1;
      if (this.options.removeEmpty && picked.every((cell) => cell.trim() === "")) {
        this.stats.emptyRemoved += 1;
        continue;
      }
      if (this.options.removeDuplicates) {
        const key = JSON.stringify(picked);
        if (this.seen.has(key)) {
          this.stats.duplicatesRemoved += 1;
          continue;
        }
        this.seen.add(key);
      }
      this.stats.rowsWritten += 1;
      out.push(picked);
    }
    return out;
  }
}
