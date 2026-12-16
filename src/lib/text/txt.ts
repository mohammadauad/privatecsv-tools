/**
 * Plain text tables <-> rows: delimited text (tab, pipe, semicolon, comma...), columns separated
 * by runs of spaces, fixed-width reports and one value per line. Used by TXT to CSV and CSV to TXT.
 */
import Papa from "papaparse";

export type TextLayout =
  | { kind: "delimited"; delimiter: string }
  /** Columns separated by two or more spaces (or tabs). */
  | { kind: "spaces" }
  /** Any run of whitespace separates columns. */
  | { kind: "whitespace" }
  /** Columns start at these character positions (the first is 0). */
  | { kind: "fixed"; starts: number[]; skip: number }
  | { kind: "lines" };

const CANDIDATES = ["\t", "|", ";", ",", "~", "^"];

/** Lines that only draw a table: "-----", "+---+---+", "|===|", "  ---  ----". */
export function isRuleLine(line: string): boolean {
  return /^[\s\-=+|:_*]+$/.test(line) && /[-=_]{3,}/.test(line);
}

function contentLines(text: string): string[] {
  return text.split(/\r\n|\r|\n/).filter((line) => line.trim() !== "" && !isRuleLine(line));
}

function count(line: string, char: string): number {
  let n = 0;
  let quoted = false;
  for (const c of line) {
    if (c === '"') quoted = !quoted;
    else if (c === char && !quoted) n++;
  }
  return n;
}

/** Most frequent value and the share of lines that have it. */
function mode(values: number[]): { value: number; share: number } {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = { value: 0, share: 0 };
  for (const [value, n] of counts) {
    if (n / values.length > best.share || (n / values.length === best.share && value > best.value))
      best = { value, share: n / values.length };
  }
  return best;
}

export interface FixedColumns {
  /** Character position where each column starts (the first is 0). */
  starts: number[];
  /** Leading lines that do not follow the columns (a report title), left out. */
  skip: number;
}

/**
 * Column starts when every line is blank at the same positions; null when they do not line up.
 * `minGap` is how many blank positions in a row separate two columns: with 2, the single space in
 * “750 ml” does not split a value.
 */
function alignedStarts(lines: string[], minGap: number): number[] | null {
  if (lines.length < 2) return null;
  const width = Math.max(...lines.map((line) => line.length));
  const blank: boolean[] = [];
  for (let i = 0; i < width; i++)
    blank.push(lines.every((line) => i >= line.length || line[i] === " "));
  const starts: number[] = [0];
  let run = 0;
  for (let i = 0; i < width; i++) {
    if (blank[i]) run++;
    else {
      if (i > 0 && run >= minGap) starts.push(i);
      run = 0;
    }
  }
  if (blank[0]) starts.shift();
  if (starts.length < 2) return null;
  // Most lines must fill at least two columns and reach the second one.
  const filled = lines.map(
    (line) => starts.filter((start, k) => line.slice(start, starts[k + 1] ?? width).trim()).length,
  );
  const reaching = lines.filter((line) => line.length > starts[1]!).length / lines.length;
  // A column only one line uses is a title or a stray value, not a column.
  const minUse = lines.length >= 4 ? 2 : 1;
  const used = starts.every(
    (start, k) =>
      lines.filter((line) => line.slice(start, starts[k + 1] ?? width).trim()).length >= minUse,
  );
  const m = mode(filled);
  return used && m.value >= 2 && m.share >= 0.6 && reaching >= 0.8 ? starts : null;
}

/**
 * Columns of a fixed-width report, from the character positions that are blank on every line.
 * Up to three leading lines that do not line up (a report title, a date) are skipped.
 */
export function detectFixedWidth(lines: string[]): FixedColumns | null {
  for (const minGap of [2, 1]) {
    for (let skip = 0; skip <= Math.min(3, lines.length - 3); skip++) {
      const starts = alignedStarts(lines.slice(skip), minGap);
      if (starts) return { starts, skip };
    }
  }
  return null;
}

/** A dashed line under the header ("-----  ---  ------"): two or more runs of - or =. */
const DASH_RULE = /^ *[-=]{2,}(?: +[-=]{2,})+ *$/;

/**
 * Columns given by the dashed line under a report header (SQL*Plus, sqlcmd, mainframe and ERP
 * reports): each run of dashes is one column, which is exact even when values hold single spaces
 * or numbers are right-aligned.
 */
export function dashRuleColumns(text: string): FixedColumns | null {
  const raw = text.split(/\r\n|\r|\n/).slice(0, 30);
  const ruleIndex = raw.findIndex((line) => DASH_RULE.test(line));
  if (ruleIndex < 1) return null;
  const starts = [...raw[ruleIndex]!.matchAll(/[-=]+/g)].map((match) => match.index);
  if (starts[0] !== 0) starts[0] = 0;
  let header = ruleIndex - 1;
  while (header > 0 && raw[header]!.trim() === "") header--;
  const skip = raw
    .slice(0, header)
    .filter((line) => line.trim() !== "" && !isRuleLine(line)).length;
  return { starts, skip };
}

/** Fixed-width columns of a text, when its lines line up; null otherwise. */
export function fixedLayout(text: string): TextLayout | null {
  const spaced = text.replace(/\t/g, "    ");
  const found = dashRuleColumns(spaced) ?? detectFixedWidth(contentLines(spaced).slice(0, 200));
  return found ? { kind: "fixed", ...found } : null;
}

/** Guesses how the columns of a text file are separated. */
export function detectLayout(text: string): TextLayout {
  const lines = contentLines(text).slice(0, 200);
  if (lines.length === 0) return { kind: "lines" };

  let best: { delimiter: string; share: number; value: number } | null = null;
  for (const delimiter of CANDIDATES) {
    const m = mode(lines.map((line) => count(line, delimiter)));
    if (m.value === 0 || m.share < 0.8) continue;
    if (!best || m.share > best.share + 0.05) best = { delimiter, ...m };
  }
  if (best) return { kind: "delimited", delimiter: best.delimiter };

  const tabs = lines.some((line) => line.includes("\t"));
  const ruled = tabs ? null : dashRuleColumns(text);
  if (ruled) return { kind: "fixed", ...ruled };
  const spaced = mode(lines.map((line) => line.trim().split(/ {2,}|\t+/).length));
  const fixed = tabs ? null : detectFixedWidth(lines);
  // Same columns either way: splitting on spaces also copes with slightly misaligned lines.
  if (fixed && !(spaced.share === 1 && spaced.value === fixed.starts.length))
    return { kind: "fixed", ...fixed };
  if (spaced.value >= 2 && spaced.share >= 0.8) return { kind: "spaces" };
  const words = mode(lines.map((line) => line.trim().split(/\s+/).length));
  if (words.value >= 2 && words.share >= 0.9) return { kind: "whitespace" };
  return { kind: "lines" };
}

export function describeLayout(layout: TextLayout): string {
  switch (layout.kind) {
    case "delimited": {
      const names: Record<string, string> = {
        "\t": "tab",
        "|": "pipe (|)",
        ";": "semicolon (;)",
        ",": "comma (,)",
        " ": "space",
      };
      return `${names[layout.delimiter] ?? `“${layout.delimiter}”`} separated`;
    }
    case "spaces":
      return "columns separated by 2+ spaces";
    case "whitespace":
      return "columns separated by spaces";
    case "fixed":
      return `fixed-width, ${layout.starts.length} columns`;
    case "lines":
      return "one value per line";
  }
}

export interface ParseTextOptions {
  /** Trim spaces around values. */
  trim: boolean;
}

function splitPipeLine(line: string): string[] {
  let text = line.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|")) text = text.slice(0, -1);
  return text.split("|");
}

/** Reads every row of a text table. Rule lines (---, +---+) and blank lines are left out. */
export function parseText(text: string, layout: TextLayout, options: ParseTextOptions): string[][] {
  const clean = (row: string[]) => (options.trim ? row.map((value) => value.trim()) : row);
  if (layout.kind === "delimited") {
    const bordered = layout.delimiter === "|" && /^\s*\|/m.test(text);
    if (bordered) return contentLines(text).map((line) => clean(splitPipeLine(line)));
    const rows = Papa.parse<string[]>(text, {
      delimiter: layout.delimiter,
      skipEmptyLines: "greedy",
    }).data;
    return rows.filter((row) => !(row.length === 1 && isRuleLine(row[0]!))).map(clean);
  }
  const lines = contentLines(text);
  switch (layout.kind) {
    case "spaces":
      return lines.map((line) => clean(line.trim().split(/ {2,}|\t+/)));
    case "whitespace":
      return lines.map((line) => line.trim().split(/\s+/));
    case "fixed":
      return lines
        .slice(layout.skip)
        .map((line) =>
          clean(
            layout.starts.map((start, k) => line.slice(start, layout.starts[k + 1] ?? undefined)),
          ),
        );
    case "lines":
      return lines.map((line) => clean([line]));
  }
}

/** Pads short rows so every row has as many cells as the widest one. */
export function rectangle(rows: string[][]): string[][] {
  const width = Math.max(0, ...rows.map((row) => row.length));
  return rows.map((row) =>
    row.length < width ? [...row, ...Array(width - row.length).fill("")] : row,
  );
}

// ---------------------------------------------------------------------------------------------
// CSV -> text

export type TextFormat = "tab" | "fixed" | "pipe" | "custom";

export interface WriteTextOptions {
  format: TextFormat;
  /** Separator for "custom". */
  separator: string;
  /** Fixed width: a line of dashes under the first row. */
  underlineHeader: boolean;
}

/** Display width: counts characters (code points), not UTF-16 units. */
const widthOf = (value: string) => [...value].length;

const flat = (value: string) => value.replace(/\r\n|\r|\n/g, " ").replace(/\t/g, " ");

export function rowsToText(rows: string[][], options: WriteTextOptions): string {
  const table = rectangle(rows.map((row) => row.map(flat)));
  if (options.format === "tab") return table.map((row) => row.join("\t")).join("\r\n");
  if (options.format === "custom")
    return table.map((row) => row.join(options.separator)).join("\r\n");

  const widths = (table[0] ?? []).map((_, c) =>
    Math.max(options.format === "pipe" ? 3 : 1, ...table.map((row) => widthOf(row[c]!))),
  );
  const pad = (value: string, c: number) => value + " ".repeat(widths[c]! - widthOf(value));
  if (options.format === "pipe") {
    const line = (row: string[]) => `| ${row.map(pad).join(" | ")} |`;
    const rule = `|${widths.map((w) => "-".repeat(w + 2)).join("|")}|`;
    return [line(table[0] ?? []), rule, ...table.slice(1).map(line)].join("\r\n");
  }
  const line = (row: string[]) => row.map(pad).join("  ").trimEnd();
  const lines = table.map(line);
  if (options.underlineHeader && lines.length > 0)
    lines.splice(1, 0, widths.map((w) => "-".repeat(w)).join("  "));
  return lines.join("\r\n");
}
