/**
 * In-memory CSV table for the viewer: rows are kept as parsed, and every view (search, column
 * filter, sort, page) is computed on demand from row indexes, so the rows themselves are never
 * copied or reordered.
 */

export type SortDirection = "asc" | "desc";

export interface ViewQuery {
  /** First row is a header (shown as column names, never filtered or sorted). */
  hasHeader: boolean;
  /** Case-insensitive text to find; empty shows every row. */
  search: string;
  /** Column index to search in, or null for every column. */
  searchColumn: number | null;
  sort: { column: number; direction: SortDirection } | null;
}

export interface ViewPage {
  columns: string[];
  /** Data rows matching the query. */
  matched: number;
  /** Data rows in the file (header excluded). */
  total: number;
  /** `number` is the 1-based position of the row in the file, header included. */
  rows: { number: number; cells: string[] }[];
}

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const NUMBER = /^\s*[-+]?(?:\d+(?:[.,]\d+)?|\d{1,3}(?:,\d{3})+(?:\.\d+)?)\s*$/;

function asNumber(value: string): number | null {
  if (!NUMBER.test(value)) return null;
  const trimmed = value.trim();
  // 1,234.5 (thousands separator) vs 3,14 (decimal comma).
  const normalized = /^\s*[-+]?\d{1,3}(,\d{3})+(\.\d+)?\s*$/.test(trimmed)
    ? trimmed.replace(/,/g, "")
    : trimmed.replace(",", ".");
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

/** Numbers sort by value, text with a natural order (file2 before file10); empty cells go last. */
export function compareCells(a: string, b: string): number {
  const emptyA = a.trim() === "";
  const emptyB = b.trim() === "";
  if (emptyA || emptyB) return emptyA === emptyB ? 0 : emptyA ? 1 : -1;
  const numberA = asNumber(a);
  const numberB = asNumber(b);
  if (numberA !== null && numberB !== null) return numberA - numberB;
  if (numberA !== null) return -1;
  if (numberB !== null) return 1;
  return collator.compare(a, b);
}

export function defaultColumnName(index: number): string {
  return `Column ${index + 1}`;
}

export class CsvTable {
  readonly rows: string[][] = [];
  width = 0;
  private cacheKey = "";
  private cache: number[] = [];

  add(rows: string[][]): void {
    for (const row of rows) {
      this.rows.push(row);
      if (row.length > this.width) this.width = row.length;
    }
    this.cacheKey = "";
  }

  columns(hasHeader: boolean): string[] {
    const header = hasHeader ? (this.rows[0] ?? []) : [];
    return Array.from({ length: this.width }, (_, i) => {
      const name = (header[i] ?? "").replace(/^﻿/, "").trim();
      return name || defaultColumnName(i);
    });
  }

  /** Indexes of the data rows matching the query, in display order. */
  matches(query: ViewQuery): number[] {
    const key = JSON.stringify([
      query.hasHeader,
      query.search.toLowerCase(),
      query.searchColumn,
      query.sort,
    ]);
    if (key === this.cacheKey) return this.cache;

    const first = query.hasHeader ? 1 : 0;
    const needle = query.search.trim().toLowerCase();
    const indexes: number[] = [];
    for (let i = first; i < this.rows.length; i++) {
      const row = this.rows[i]!;
      if (needle) {
        const found =
          query.searchColumn === null
            ? row.some((cell) => cell.toLowerCase().includes(needle))
            : (row[query.searchColumn] ?? "").toLowerCase().includes(needle);
        if (!found) continue;
      }
      indexes.push(i);
    }

    if (query.sort) {
      const { column, direction } = query.sort;
      const sign = direction === "asc" ? 1 : -1;
      // Empty cells stay last in both directions; ties keep the file order.
      indexes.sort((a, b) => {
        const cellA = this.rows[a]![column] ?? "";
        const cellB = this.rows[b]![column] ?? "";
        const emptyA = cellA.trim() === "";
        const emptyB = cellB.trim() === "";
        if (emptyA !== emptyB) return emptyA ? 1 : -1;
        return sign * compareCells(cellA, cellB) || a - b;
      });
    }

    this.cacheKey = key;
    this.cache = indexes;
    return indexes;
  }

  page(query: ViewQuery, offset: number, limit: number): ViewPage {
    const indexes = this.matches(query);
    const dataRows = this.rows.length - (query.hasHeader && this.rows.length > 0 ? 1 : 0);
    return {
      columns: this.columns(query.hasHeader),
      matched: indexes.length,
      total: dataRows,
      rows: indexes.slice(offset, offset + limit).map((index) => ({
        number: index + 1,
        cells: Array.from({ length: this.width }, (_, i) => this.rows[index]![i] ?? ""),
      })),
    };
  }

  /**
   * Matching rows in display order, with the header first when there is one. With `columns`,
   * only those column indexes are kept, in that order (missing cells become "").
   */
  exportRows(query: ViewQuery, columns: number[] | null = null): string[][] {
    const rows = this.matches(query).map((index) => this.rows[index]!);
    const all = query.hasHeader && this.rows[0] ? [this.rows[0], ...rows] : rows;
    return columns ? all.map((row) => columns.map((i) => row[i] ?? "")) : all;
  }
}
