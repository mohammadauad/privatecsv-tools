import Papa from "papaparse";
import { guessDelimiter } from "@/lib/csv/delimiter";
import { decodeCsv, detectCsvEncoding, ENCODING_NAMES } from "@/lib/csv/encoding";
import { scalarToText } from "@/lib/excel/cells";
import type { Table } from "@/lib/json/flatten";
import {
  BareAmpersandFinder,
  chooseRecordPath,
  createXmlParser,
  explainAmpersand,
  matchName,
  matchPath,
  PathCounter,
  XmlRecordCollector,
  type RecordMatcher,
} from "@/lib/xml/xml-to-csv";

export const PREVIEW_ROWS = 50;
/** Longer cell text is cut in the preview; the conversion always keeps the full value. */
export const PREVIEW_CELL_CHARS = 200;

export interface FilePreview {
  /** Column names for record-based formats (XML, JSON); null when the rows are shown as stored. */
  columns: string[] | null;
  /** First rows, as display text. For CSV and Excel the header row, if any, is the first row. */
  rows: string[][];
  /** "row" for CSV and Excel, "record" for XML and JSON. */
  unit: "row" | "record";
  /** Rows or records in the whole file; `exact` is false when estimated from the start of it. */
  total: { count: number; exact: boolean } | null;
  /** Detected properties, e.g. "Delimiter: semicolon (;)". */
  facts: string[];
  warnings: string[];
}

const DELIMITER_NAMES: Record<string, string> = {
  ",": "comma (,)",
  ";": "semicolon (;)",
  "\t": "tab",
  "|": "pipe (|)",
};

function clip(text: string): string {
  return text.length > PREVIEW_CELL_CHARS ? `${text.slice(0, PREVIEW_CELL_CHARS)}…` : text;
}

/** Rounds an estimate to 2 significant digits so it does not look more precise than it is. */
export function roundEstimate(value: number): number {
  if (value < 100) return Math.round(value);
  const magnitude = 10 ** (Math.floor(Math.log10(value)) - 1);
  return Math.round(value / magnitude) * magnitude;
}

function lineEndings(text: string): string | null {
  const index = text.search(/\r\n|\n|\r/);
  if (index < 0) return null;
  if (text.startsWith("\r\n", index)) return "Windows (CRLF)";
  return text[index] === "\n" ? "Unix (LF)" : "classic Mac (CR)";
}

/**
 * Previews the start of a CSV file. `bytes` is the beginning of a file of `fileSize` bytes; when
 * it is shorter than the file, the last partial line is ignored and the row count is estimated.
 */
export function previewCsv(bytes: Uint8Array, fileSize: number): FilePreview {
  const truncated = bytes.byteLength < fileSize;
  const facts: string[] = [];
  const warnings: string[] = [];

  const hasBom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const encoding = detectCsvEncoding(bytes, truncated);
  const text = decodeCsv(bytes, encoding, truncated);
  if (encoding === "utf-8") {
    facts.push(hasBom ? "Encoding: UTF-8 with BOM" : "Encoding: UTF-8");
  } else {
    facts.push(`Encoding: ${ENCODING_NAMES[encoding]}`);
    if (encoding === "windows-1252") {
      warnings.push(
        "This file is not UTF-8. It is read as Windows-1252, the encoding older Excel versions save CSV in, and the output is written as UTF-8. If accented letters look wrong below, the file uses another encoding: re-save it as “CSV UTF-8” in Excel.",
      );
    }
  }

  let body = text;
  if (truncated) {
    const lastBreak = Math.max(body.lastIndexOf("\n"), body.lastIndexOf("\r"));
    if (lastBreak > 0) body = body.slice(0, lastBreak);
  }
  const delimiter = guessDelimiter(body, false);
  const allRows = Papa.parse<string[]>(body, { delimiter, skipEmptyLines: "greedy" }).data;

  facts.unshift(`Delimiter: ${DELIMITER_NAMES[delimiter] ?? `"${delimiter}"`}`);
  const endings = lineEndings(body);
  if (endings) facts.push(`Line endings: ${endings}`);

  const rows = allRows.slice(0, PREVIEW_ROWS).map((row) => row.map(clip));
  const width = rows[0]?.length ?? 0;
  facts.push(`Columns: ${width.toLocaleString("en-US")}`);
  if (rows.some((row) => row.length !== width)) {
    warnings.push(
      "Some rows have a different number of fields than the first row. The CSV validator lists them with their row numbers.",
    );
  }

  let total: FilePreview["total"] = { count: allRows.length, exact: true };
  if (truncated) {
    const sampleBytes = new TextEncoder().encode(body).byteLength;
    total =
      allRows.length > 0 && sampleBytes > 0
        ? { count: roundEstimate((allRows.length * fileSize) / sampleBytes), exact: false }
        : null;
  }
  return { columns: null, rows, unit: "row", total, facts, warnings };
}

/** Previews rows read from a spreadsheet as displayed text. */
export function previewSheet(
  rows: unknown[][],
  totalRows: number,
  sheet: string,
  sheetCount: number,
): FilePreview {
  const shown = rows
    .slice(0, PREVIEW_ROWS)
    .map((row) => row.map((cell) => clip(String(cell ?? ""))));
  const width = shown.reduce((max, row) => Math.max(max, row.length), 0);
  return {
    columns: null,
    rows: shown.map((row) => [...row, ...new Array<string>(width - row.length).fill("")]),
    unit: "row",
    total: { count: totalRows, exact: true },
    facts: [
      sheetCount > 1 ? `Sheet: ${sheet} (1 of ${sheetCount} shown)` : `Sheet: ${sheet}`,
      `Columns: ${width.toLocaleString("en-US")}`,
      "Values as displayed in Excel",
    ],
    warnings: [],
  };
}

/** Previews a JSON table: records already found and flattened into columns. */
export function previewJson(table: Table, recordsPath: string | null): FilePreview {
  return {
    columns: table.columns,
    rows: table.rows.slice(0, PREVIEW_ROWS).map((row) => row.map((v) => clip(scalarToText(v)))),
    unit: "record",
    total: { count: table.rows.length, exact: true },
    facts: [
      recordsPath === null
        ? "Records: top-level array or JSON Lines"
        : `Records: in the "${recordsPath}" array`,
      `Columns: ${table.columns.length.toLocaleString("en-US")} (nested fields joined with dots)`,
    ],
    warnings: [],
  };
}

class StopParsing extends Error {}

/**
 * Previews the start of an XML document: finds the row element (or uses `recordTag`) and reads
 * the first records. `truncated` means `text` is only the beginning of a file of `fileSize` bytes
 * whose first `sampleBytes` bytes it holds.
 */
export function previewXml(
  text: string,
  options: { recordTag: string; encoding: string; fileSize: number; sampleBytes: number },
): FilePreview {
  const truncated = options.sampleBytes < options.fileSize;
  let matcher: RecordMatcher;
  let label: string;
  const tag = options.recordTag.trim();
  if (tag) {
    matcher = matchName(tag);
    label = `<${tag}>`;
  } else {
    const counter = new PathCounter();
    try {
      createXmlParser(counter).write(text).close();
    } catch {
      // A sample cut mid-document ends with a parse error; the structure seen so far is enough.
    }
    const path = chooseRecordPath(counter.counts);
    if (!path) throw new Error("No XML elements were found at the start of this file.");
    matcher = matchPath(path);
    label = `<${path.join("/")}>`;
  }

  const records: Map<string, string>[] = [];
  let count = 0;
  let malformed: string | null = null;
  try {
    createXmlParser(
      new XmlRecordCollector(matcher, (record) => {
        count += 1;
        if (records.length < PREVIEW_ROWS) records.push(record);
        else if (truncated) throw new StopParsing();
      }),
    )
      .write(text)
      .close();
  } catch (error) {
    if (!(error instanceof StopParsing) && !truncated) {
      malformed = error instanceof Error ? error.message : String(error);
      const finder = new BareAmpersandFinder();
      finder.write(text);
      const problem = finder.problem;
      if (problem && explainAmpersand(problem, malformed)) {
        malformed = `${problem.entity ?? "a lone “&”"} on line ${problem.line}`;
      }
    }
  }
  if (records.length === 0) {
    throw new Error(
      malformed
        ? `This XML is not well-formed (${malformed}).`
        : `No ${label} elements were found${truncated ? " at the start of the file" : ""}.`,
    );
  }

  const columns = [...new Set(records.flatMap((record) => [...record.keys()]))];
  const warnings = malformed
    ? [`The XML is not well-formed after record ${count.toLocaleString("en-US")} (${malformed}).`]
    : [];
  return {
    columns,
    rows: records.map((record) => columns.map((column) => clip(record.get(column) ?? ""))),
    unit: "record",
    total: truncated ? null : { count, exact: true },
    facts: [
      `Row element: ${label}`,
      `Encoding: ${options.encoding.toUpperCase()}`,
      `Columns in the first ${records.length.toLocaleString("en-US")} records: ${columns.length.toLocaleString("en-US")}`,
    ],
    warnings,
  };
}
