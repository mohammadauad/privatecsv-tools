/** What the repair changed, for the summary shown next to the download. */
export interface RepairStats {
  blankRowsRemoved: number;
  /** Header names trimmed, filled in or made unique. */
  headerFixes: string[];
  /** Rows that were short and got empty cells at the end. */
  paddedRows: number;
  /** Rows whose extra cells were all empty and were dropped. */
  trimmedRows: number;
  /** Rows that still have extra non-empty cells: left as they are. */
  longRows: number;
  /** Record numbers of the first long rows, for the message. */
  longRowNumbers: number[];
  /**
   * Record numbers of rows with a quote that is never closed: the parser read the following lines
   * into one value. They are written as they are, because only the user knows where the quote ends.
   */
  quoteRowNumbers: number[];
}

const MAX_LISTED = 20;

function isBlank(row: string[]): boolean {
  return row.every((cell) => cell.trim() === "");
}

/** Trims names, names empty columns and makes duplicates unique ("email", "email_2"). */
export function repairHeader(header: string[]): { names: string[]; fixes: string[] } {
  const fixes: string[] = [];
  const used = new Set<string>();
  const names = header.map((raw, i) => {
    const original = i === 0 ? raw.replace(/^\uFEFF/, "") : raw;
    let name = original.trim();
    if (name === "") {
      name = `column_${i + 1}`;
      fixes.push(`Column ${i + 1} had no name: named "${name}".`);
    } else if (name !== original) {
      fixes.push(`Removed spaces around "${name}".`);
    }
    if (used.has(name.toLowerCase())) {
      let n = 2;
      while (used.has(`${name}_${n}`.toLowerCase())) n += 1;
      fixes.push(`Second "${name}" column renamed "${name}_${n}".`);
      name = `${name}_${n}`;
    }
    used.add(name.toLowerCase());
    return name;
  });
  return { names, fixes };
}

/**
 * Rewrites rows into a clean table: no empty rows, a usable header, every row with the header's
 * number of cells when that loses nothing. A row with extra values is kept as it is, never cut.
 */
export class CsvRepairer {
  private rowNumber = 0;
  private expected: number | null = null;
  private headerDone: boolean;
  /** Blank rows seen since the last row with data; trailing ones at the end of the file are not counted. */
  private pendingBlank = 0;
  private readonly stats: RepairStats = {
    blankRowsRemoved: 0,
    headerFixes: [],
    paddedRows: 0,
    trimmedRows: 0,
    longRows: 0,
    longRowNumbers: [],
    quoteRowNumbers: [],
  };

  constructor(hasHeader: boolean) {
    this.headerDone = !hasHeader;
  }

  /** `brokenQuotes` holds indexes, within `rows`, of rows the parser reported a quote error on. */
  push(rows: string[][], brokenQuotes: ReadonlySet<number> = new Set()): string[][] {
    const out: string[][] = [];
    for (const [index, row] of rows.entries()) {
      this.rowNumber += 1;
      if (isBlank(row)) {
        this.pendingBlank += 1;
        continue;
      }
      this.stats.blankRowsRemoved += this.pendingBlank;
      this.pendingBlank = 0;
      if (!this.headerDone) {
        this.headerDone = true;
        const { names, fixes } = repairHeader(row);
        this.stats.headerFixes = fixes;
        this.expected = names.length;
        out.push(names);
        continue;
      }
      if (brokenQuotes.has(index)) {
        if (this.stats.quoteRowNumbers.length < MAX_LISTED) {
          this.stats.quoteRowNumbers.push(this.rowNumber);
        }
        out.push(row);
        continue;
      }
      if (this.expected === null) this.expected = row.length;
      out.push(this.fit(row, this.expected));
    }
    return out;
  }

  result(): RepairStats {
    return {
      ...this.stats,
      longRowNumbers: [...this.stats.longRowNumbers],
      quoteRowNumbers: [...this.stats.quoteRowNumbers],
    };
  }

  private fit(row: string[], width: number): string[] {
    if (row.length === width) return row;
    if (row.length < width) {
      this.stats.paddedRows += 1;
      return [...row, ...Array<string>(width - row.length).fill("")];
    }
    if (row.slice(width).every((cell) => cell.trim() === "")) {
      this.stats.trimmedRows += 1;
      return row.slice(0, width);
    }
    this.stats.longRows += 1;
    if (this.stats.longRowNumbers.length < MAX_LISTED) {
      this.stats.longRowNumbers.push(this.rowNumber);
    }
    return row;
  }
}
