/** Helpers shared by the Markdown, HTML and TSV table converters. */

export interface ParsedTable {
  rows: string[][];
  /** Short description for the table picker, e.g. "Table 2 (line 14)" or its caption. */
  label: string;
}

/** Pads every row to the width of the widest one. */
export function rectangular(rows: string[][]): string[][] {
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  return rows.map((row) => Array.from({ length: width }, (_, i) => row[i] ?? ""));
}

/** Header names for the output: the first row, or Column 1, Column 2... */
export function headerAndBody(
  rows: string[][],
  hasHeader: boolean,
): { header: string[]; body: string[][] } {
  const table = rectangular(rows);
  const width = table[0]?.length ?? 0;
  if (hasHeader && table.length > 0) {
    const header = table[0]!.map((cell, i) => cell.replace(/^﻿/, "").trim() || `Column ${i + 1}`);
    return { header, body: table.slice(1) };
  }
  return { header: Array.from({ length: width }, (_, i) => `Column ${i + 1}`), body: table };
}

const NUMBER = /^\s*[-+]?(?:[$€£¥]\s?)?(?:\d{1,3}(?:[,\s]\d{3})+|\d+)(?:[.,]\d+)?\s*%?\s*$/;

/** True when every non-empty value of the column looks like a number (amounts, percentages). */
export function isNumericColumn(body: string[][], column: number): boolean {
  let seen = false;
  for (const row of body) {
    const value = row[column] ?? "";
    if (value.trim() === "") continue;
    if (!NUMBER.test(value)) return false;
    seen = true;
  }
  return seen;
}
