const SEP = "\u0001";

function normalizeHeader(name: string): string {
  return name.replace(/^\uFEFF/, "").trim();
}

/** Stable signature for a list of cell values (used as a Map key). */
export function cellSignature(cells: readonly string[]): string {
  return cells.map((cell) => cell.replace(/^\uFEFF/, "")).join(SEP);
}

function isBlankRow(row: string[]): boolean {
  return row.every((cell) => cell.trim() === "");
}

export interface CompareOptions {
  hasHeader: boolean;
  /**
   * Column indices that form the match key. Empty means whole-row comparison (every column is the
   * key). With a key, rows that share the key but differ elsewhere are reported as changed.
   */
  keyColumns: number[];
  skipEmpty: boolean;
}

export interface CompareStats {
  rowsA: number;
  rowsB: number;
  onlyA: number;
  onlyB: number;
  both: number;
  changed: number;
  /** Duplicate keys ignored after the first occurrence (key mode only). */
  duplicateKeysA: number;
  duplicateKeysB: number;
}

export interface CompareBuckets {
  header: string[] | null;
  onlyA: string[][];
  onlyB: string[][];
  changedA: string[][];
  changedB: string[][];
  stats: CompareStats;
}

/**
 * Aligns a data row from one file onto a target header layout. Columns are matched by normalized
 * name; missing columns become empty cells.
 */
export function alignRow(row: string[], sourceHeader: string[], targetHeader: string[]): string[] {
  const indexByName = new Map<string, number>();
  sourceHeader.forEach((name, i) => {
    const key = normalizeHeader(name);
    if (!indexByName.has(key)) indexByName.set(key, i);
  });
  return targetHeader.map((name) => {
    const i = indexByName.get(normalizeHeader(name));
    return i === undefined ? "" : (row[i] ?? "");
  });
}

/** Union of two headers: A's columns first, then any name only present in B. */
export function unionHeader(headerA: string[], headerB: string[]): string[] {
  const out = headerA.map(normalizeHeader);
  const seen = new Set(out);
  for (const raw of headerB) {
    const name = normalizeHeader(raw);
    if (!seen.has(name)) {
      seen.add(name);
      out.push(name);
    }
  }
  return out;
}

function padRow(row: string[], width: number): string[] {
  if (row.length >= width) return row.slice(0, width);
  return [...row, ...Array<string>(width - row.length).fill("")];
}

/**
 * Compares two tables already loaded as rows. Callers that stream should accumulate first; matching
 * needs both sides in memory.
 */
export function compareRows(
  rowsA: string[][],
  rowsB: string[][],
  options: CompareOptions,
): CompareBuckets {
  let header: string[] | null = null;
  let dataA = rowsA;
  let dataB = rowsB;

  if (options.hasHeader) {
    const headerA = rowsA[0];
    const headerB = rowsB[0];
    if (!headerA || !headerB) {
      throw new Error('Both files need a header row when "Files have a header row" is ticked.');
    }
    header = unionHeader(headerA, headerB);
    dataA = rowsA.slice(1).map((row) => alignRow(row, headerA, header!));
    dataB = rowsB.slice(1).map((row) => alignRow(row, headerB, header!));
  }

  if (options.skipEmpty) {
    dataA = dataA.filter((row) => !isBlankRow(row));
    dataB = dataB.filter((row) => !isBlankRow(row));
  }

  const width =
    header?.length ?? Math.max(0, ...dataA.map((r) => r.length), ...dataB.map((r) => r.length), 0);
  dataA = dataA.map((row) => padRow(row, width));
  dataB = dataB.map((row) => padRow(row, width));

  const keyColumns = options.keyColumns;
  if (keyColumns.some((i) => i < 0 || i >= width)) {
    throw new Error("Choose key columns that exist in the files.");
  }

  const keyOf = (row: string[]) =>
    keyColumns.length > 0 ? cellSignature(keyColumns.map((i) => row[i] ?? "")) : cellSignature(row);

  const onlyA: string[][] = [];
  const onlyB: string[][] = [];
  const changedA: string[][] = [];
  const changedB: string[][] = [];
  let both = 0;
  let duplicateKeysA = 0;
  let duplicateKeysB = 0;

  if (keyColumns.length === 0) {
    // Multiset of full-row signatures.
    const countsA = new Map<string, { row: string[]; count: number }>();
    for (const row of dataA) {
      const key = keyOf(row);
      const entry = countsA.get(key);
      if (entry) entry.count += 1;
      else countsA.set(key, { row, count: 1 });
    }
    const countsB = new Map<string, { row: string[]; count: number }>();
    for (const row of dataB) {
      const key = keyOf(row);
      const entry = countsB.get(key);
      if (entry) entry.count += 1;
      else countsB.set(key, { row, count: 1 });
    }

    for (const [key, entryA] of countsA) {
      const inB = countsB.get(key)?.count ?? 0;
      const shared = Math.min(entryA.count, inB);
      both += shared;
      for (let i = 0; i < entryA.count - shared; i += 1) onlyA.push(entryA.row);
    }
    for (const [key, entryB] of countsB) {
      const inA = countsA.get(key)?.count ?? 0;
      const shared = Math.min(inA, entryB.count);
      for (let i = 0; i < entryB.count - shared; i += 1) onlyB.push(entryB.row);
    }
  } else {
    // First row wins per key; later duplicates are counted and skipped.
    const mapA = new Map<string, string[]>();
    for (const row of dataA) {
      const key = keyOf(row);
      if (mapA.has(key)) duplicateKeysA += 1;
      else mapA.set(key, row);
    }
    const mapB = new Map<string, string[]>();
    for (const row of dataB) {
      const key = keyOf(row);
      if (mapB.has(key)) duplicateKeysB += 1;
      else mapB.set(key, row);
    }

    for (const [key, rowA] of mapA) {
      const rowB = mapB.get(key);
      if (!rowB) {
        onlyA.push(rowA);
        continue;
      }
      if (cellSignature(rowA) === cellSignature(rowB)) both += 1;
      else {
        changedA.push(rowA);
        changedB.push(rowB);
      }
    }
    for (const [key, rowB] of mapB) {
      if (!mapA.has(key)) onlyB.push(rowB);
    }
  }

  return {
    header,
    onlyA,
    onlyB,
    changedA,
    changedB,
    stats: {
      rowsA: dataA.length,
      rowsB: dataB.length,
      onlyA: onlyA.length,
      onlyB: onlyB.length,
      both,
      changed: changedA.length,
      duplicateKeysA,
      duplicateKeysB,
    },
  };
}

/** One line of the on-screen diff. Rows are aligned on the shared header. */
export type DiffRow =
  | { kind: "changed"; a: string[]; b: string[] }
  | { kind: "removed"; a: string[] }
  | { kind: "added"; b: string[] };

/**
 * The rows to show on screen: changed rows first, then rows only in the first file, then rows only
 * in the second, at most `limitPerKind` of each so a huge diff stays light. The full lists stay
 * available in the downloaded files.
 */
export function diffRows(buckets: CompareBuckets, limitPerKind: number): DiffRow[] {
  const rows: DiffRow[] = [];
  const changed = Math.min(buckets.changedA.length, limitPerKind);
  for (let i = 0; i < changed; i += 1) {
    rows.push({ kind: "changed", a: buckets.changedA[i]!, b: buckets.changedB[i]! });
  }
  for (const a of buckets.onlyA.slice(0, limitPerKind)) rows.push({ kind: "removed", a });
  for (const b of buckets.onlyB.slice(0, limitPerKind)) rows.push({ kind: "added", b });
  return rows;
}

const KEY_NAME = /^(id|key|code|sku|uuid|guid|ref|reference|email|e-mail)$|[_ -]id$/i;
/** customerId, orderID: a lower-case letter then "Id"/"ID" (not "paid" or "valid"). */
const CAMEL_ID = /[a-z](Id|ID)$/;

/**
 * A column that can serve as the match key: its name looks like an identifier and its values are
 * filled and unique in the first file. Returns its index, or null when no column qualifies.
 */
export function suggestKeyColumn(header: string[], rowsA: string[][]): number | null {
  for (let column = 0; column < header.length; column += 1) {
    const name = header[column]!.trim();
    if (!KEY_NAME.test(name) && !CAMEL_ID.test(name)) continue;
    const seen = new Set<string>();
    let unique = rowsA.length > 0;
    for (const row of rowsA) {
      const value = (row[column] ?? "").trim();
      if (value === "" || seen.has(value)) {
        unique = false;
        break;
      }
      seen.add(value);
    }
    if (unique) return column;
  }
  return null;
}
