export type Severity = "error" | "warning" | "info";

export type IssueKind =
  | "field-count"
  | "quotes"
  | "parse"
  | "blank-row"
  | "encoding"
  | "header-empty"
  | "header-duplicate"
  | "header-spaces"
  | "bom"
  | "no-data";

export interface ValidationIssue {
  severity: Severity;
  kind: IssueKind;
  /** 1-based record number (a quoted field spanning lines still counts as one row), or null. */
  row: number | null;
  message: string;
  /** The row as parsed, for display; long values and very wide rows are clipped. */
  cells?: string[];
  /** Number of fields the row really has (`cells` may be clipped). */
  fieldCount?: number;
  /** 0-based column the issue is about, for header issues. */
  column?: number;
}

export interface ParseErrorLike {
  type: string;
  code: string;
  message: string;
  /** 0-based row index within the chunk passed to `push`. */
  row?: number;
}

export interface ValidationReport {
  dataRows: number;
  columnCount: number | null;
  /** Header names when the file has a header row, for labelling cells. */
  header: string[] | null;
  issues: ValidationIssue[];
  counts: Record<Severity, number>;
  /** Issues per kind, including those beyond the listed ones. */
  kindCounts: Partial<Record<IssueKind, number>>;
  /** True when more issues were found than are listed in `issues`. */
  truncated: boolean;
}

/** Called for every non-blank row: "invalid" rows have a structural error. */
export type RowCallback = (
  row: string[],
  rowNumber: number,
  role: "header" | "valid" | "invalid",
) => void;

export const MAX_SHOWN_CELLS = 60;
export const MAX_SHOWN_CELL_CHARS = 120;

function isBlank(row: string[]): boolean {
  return row.every((cell) => cell.trim() === "");
}

export function clipCells(row: string[]): string[] {
  return row
    .slice(0, MAX_SHOWN_CELLS)
    .map((cell) =>
      cell.length > MAX_SHOWN_CELL_CHARS ? `${cell.slice(0, MAX_SHOWN_CELL_CHARS)}…` : cell,
    );
}

/**
 * Incremental CSV validator. Feed it chunks parsed with skipEmptyLines disabled so blank rows
 * can be reported; blank rows at the very end of the file are ignored.
 */
export class CsvValidator {
  private rowNumber = 0;
  private dataRows = 0;
  private expectedFields: number | null = null;
  private header: string[] | null = null;
  private headerSeen = false;
  private pendingBlankRows: number[] = [];
  private readonly issues: ValidationIssue[] = [];
  private readonly counts: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  private readonly kindCounts: Partial<Record<IssueKind, number>> = {};
  private truncated = false;

  constructor(
    private readonly hasHeader: boolean,
    private readonly maxIssues = 500,
    private readonly onRow?: RowCallback,
  ) {}

  push(rows: string[][], parseErrors: ParseErrorLike[] = []): void {
    const offset = this.rowNumber;
    const brokenRows = new Set<number>();
    for (const error of parseErrors) {
      // PapaParse raises this for valid single-column or single-row files; a wrong delimiter
      // surfaces anyway as rows with an unexpected field count.
      if (error.code === "UndetectableDelimiter") continue;
      const quotes = error.type === "Quotes";
      const parsed = error.row === undefined ? undefined : rows[error.row];
      if (quotes && error.row !== undefined) brokenRows.add(error.row);
      this.add({
        severity: quotes ? "error" : "warning",
        kind: quotes ? "quotes" : "parse",
        row: error.row === undefined ? null : offset + error.row + 1,
        message: error.message,
        ...(parsed && { cells: clipCells(parsed), fieldCount: parsed.length }),
      });
    }

    rows.forEach((row, index) => {
      this.rowNumber += 1;
      if (isBlank(row)) {
        this.pendingBlankRows.push(this.rowNumber);
        return;
      }
      for (const blank of this.pendingBlankRows) {
        this.add({ severity: "warning", kind: "blank-row", row: blank, message: "Empty row." });
      }
      this.pendingBlankRows = [];

      if (row.some((cell) => cell.includes("\uFFFD"))) {
        this.add({
          severity: "warning",
          kind: "encoding",
          row: this.rowNumber,
          message:
            "Contains invalid characters (�). The file is probably not UTF-8 encoded, for example Windows-1252 exported from Excel.",
          cells: clipCells(row),
          fieldCount: row.length,
        });
      }

      if (this.hasHeader && !this.headerSeen) {
        this.headerSeen = true;
        this.expectedFields = row.length;
        this.header = clipCells(
          row.map((cell, i) => (i === 0 ? cell.replace(/^\uFEFF/, "") : cell)),
        );
        this.checkHeader(row);
        this.onRow?.(row, this.rowNumber, "header");
        return;
      }

      this.dataRows += 1;
      let valid = !brokenRows.has(index);
      if (this.expectedFields === null) {
        this.expectedFields = row.length;
      } else if (row.length !== this.expectedFields) {
        valid = false;
        this.add({
          severity: "error",
          kind: "field-count",
          row: this.rowNumber,
          message: `Row has ${row.length} field${row.length === 1 ? "" : "s"}, expected ${this.expectedFields}.`,
          cells: clipCells(row),
          fieldCount: row.length,
        });
      }
      this.onRow?.(row, this.rowNumber, valid ? "valid" : "invalid");
    });
  }

  finish(): ValidationReport {
    if (this.dataRows === 0) {
      this.add({
        severity: "warning",
        kind: "no-data",
        row: null,
        message: "The file contains no data rows.",
      });
    }

    return {
      dataRows: this.dataRows,
      columnCount: this.expectedFields,
      header: this.header,
      issues: this.issues,
      counts: { ...this.counts },
      kindCounts: { ...this.kindCounts },
      truncated: this.truncated,
    };
  }

  private checkHeader(header: string[]): void {
    const row = this.rowNumber;
    const cells = clipCells(header);
    if (header[0]?.startsWith("\uFEFF")) {
      this.add({
        severity: "info",
        kind: "bom",
        row,
        message: "The file starts with a UTF-8 byte order mark (BOM).",
      });
    }
    const seen = new Set<string>();
    header.forEach((raw, i) => {
      const name = raw.replace(/^\uFEFF/, "");
      const column = `Column ${i + 1}`;
      const at = { row, cells, fieldCount: header.length, column: i };
      if (name.trim() === "") {
        this.add({
          severity: "warning",
          kind: "header-empty",
          message: `${column} has an empty header name.`,
          ...at,
        });
        return;
      }
      if (name !== name.trim()) {
        this.add({
          severity: "info",
          kind: "header-spaces",
          message: `${column} header "${name}" has leading or trailing spaces.`,
          ...at,
        });
      }
      const key = name.trim().toLowerCase();
      if (seen.has(key)) {
        this.add({
          severity: "warning",
          kind: "header-duplicate",
          message: `${column} header "${name.trim()}" is a duplicate.`,
          ...at,
        });
      }
      seen.add(key);
    });
  }

  private add(issue: ValidationIssue): void {
    this.counts[issue.severity] += 1;
    this.kindCounts[issue.kind] = (this.kindCounts[issue.kind] ?? 0) + 1;
    if (this.issues.length < this.maxIssues) {
      this.issues.push(issue);
    } else {
      this.truncated = true;
    }
  }
}
