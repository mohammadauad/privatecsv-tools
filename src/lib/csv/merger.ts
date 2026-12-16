export const SOURCE_COLUMN = "source_file";

function normalize(name: string): string {
  return name.replace(/^\uFEFF/, "").trim();
}

/**
 * Keys a header row by normalized name plus occurrence count, so files that repeat a column name
 * (e.g. two "id" columns) still line up column by column.
 */
function headerKeys(header: string[]): string[] {
  const seen = new Map<string, number>();
  return header.map((raw) => {
    const name = normalize(raw);
    const occurrence = seen.get(name) ?? 0;
    seen.set(name, occurrence + 1);
    return `${name}\u0000${occurrence}`;
  });
}

export interface MergePlan {
  /** Output header row. */
  columns: string[];
  /** For each input file, the output column index of each of its columns. */
  mappings: number[][];
}

/**
 * Builds the output header as the union of all input headers, in order of first appearance.
 * Columns are matched by name (ignoring surrounding whitespace and a UTF-8 BOM).
 */
export function planMerge(headers: string[][], addSourceColumn: boolean): MergePlan {
  const columns: string[] = [];
  const indexByKey = new Map<string, number>();

  const mappings = headers.map((header) =>
    headerKeys(header).map((key, i) => {
      let index = indexByKey.get(key);
      if (index === undefined) {
        index = columns.length;
        indexByKey.set(key, index);
        columns.push(normalize(header[i] ?? ""));
      }
      return index;
    }),
  );

  if (addSourceColumn) columns.push(SOURCE_COLUMN);
  return { columns, mappings };
}

/** Reorders a data row from one input file into the merged column layout. */
export function mapRow(
  row: string[],
  mapping: number[],
  width: number,
  sourceName: string | null,
): string[] {
  const out: string[] = new Array<string>(width).fill("");
  const limit = Math.min(row.length, mapping.length);
  for (let i = 0; i < limit; i += 1) {
    out[mapping[i]!] = row[i]!;
  }
  if (sourceName !== null) out[width - 1] = sourceName;
  return out;
}

/** For each merged column, which input files have it: `present[column][file]`. */
export interface ColumnCoverage {
  columns: string[];
  present: boolean[][];
  /** Number of columns every file has. */
  shared: number;
}

export function columnCoverage(headers: string[][]): ColumnCoverage {
  const plan = planMerge(headers, false);
  const present = plan.columns.map(() => headers.map(() => false));
  plan.mappings.forEach((mapping, file) => {
    for (const column of mapping) present[column]![file] = true;
  });
  return {
    columns: plan.columns,
    present,
    shared: present.filter((files) => files.every(Boolean)).length,
  };
}
