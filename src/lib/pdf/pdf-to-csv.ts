/**
 * Table extraction from the text layer of a PDF.
 *
 * Input: the positioned text runs of each page (from pdf.js getTextContent, already moved to a
 * top-down coordinate system). Output: rows of cells.
 *
 * 1. Runs on the same baseline form a line; runs closer than a word gap form a segment.
 * 2. Lines with two or more segments are table lines. The most common segment count among them
 *    gives the reference lines, and the union of their segments' x ranges gives the columns.
 * 3. Every line between the first and the last table line of the page becomes a row, each
 *    segment going to the column it overlaps most. A line printed just under a row with fewer
 *    cells is a wrapped continuation and is joined to that row.
 */

export interface TextRun {
  str: string;
  /** Left edge, in PDF units from the left of the page. */
  x: number;
  /** Baseline, in PDF units from the top of the page. */
  y: number;
  width: number;
  /** Font size (pdf.js item height). */
  height: number;
}

export interface PageText {
  runs: TextRun[];
}

export interface PdfTableOptions {
  /** Join a line printed tight under a row with fewer cells to that row (wrapped cell text). */
  joinWrapped: boolean;
  /** Drop rows that repeat the first row (a header printed again on every page). */
  dropRepeatedHeader: boolean;
  /** Keep lines outside tables (titles, totals, footers) as one-cell rows. */
  keepOtherText: boolean;
  /** Add a first column with the page number. */
  pageColumn: boolean;
}

export const defaultPdfTableOptions: PdfTableOptions = {
  joinWrapped: true,
  dropRepeatedHeader: true,
  keepOtherText: false,
  pageColumn: false,
};

export interface PdfTableResult {
  rows: string[][];
  /** Pages where a table was found. */
  tablePages: number;
  /** Pages with no text at all (scanned images). */
  emptyPages: number;
}

interface Segment {
  text: string;
  x0: number;
  x1: number;
}

interface Line {
  y: number;
  size: number;
  segments: Segment[];
}

/** Gap between two runs, as a share of the font size, above which they are separate cells. */
const CELL_GAP = 0.45;

function cleanText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function groupLines(runs: readonly TextRun[]): Line[] {
  const sorted = runs
    .filter((run) => run.str.trim() !== "" && Number.isFinite(run.x) && Number.isFinite(run.y))
    .map((run) => ({ ...run, height: run.height > 0 ? run.height : 10 }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: { y: number; size: number; runs: TextRun[] }[] = [];
  for (const run of sorted) {
    const line = lines.at(-1);
    if (line && Math.abs(run.y - line.y) <= Math.min(line.size, run.height) * 0.5) {
      line.runs.push(run);
      line.size = Math.max(line.size, run.height);
    } else {
      lines.push({ y: run.y, size: run.height, runs: [run] });
    }
  }
  return lines.map((line) => {
    const runs = line.runs.sort((a, b) => a.x - b.x);
    const segments: Segment[] = [];
    for (const run of runs) {
      const last = segments.at(-1);
      const x1 = run.x + Math.max(run.width, 0);
      const gap = last ? run.x - last.x1 : Infinity;
      if (last && gap < Math.min(line.size, run.height) * CELL_GAP) {
        // A space is either inside the run text or implied by a small gap.
        const joiner =
          /\s$/.test(last.text) || /^\s/.test(run.str) || gap < run.height * 0.1 ? "" : " ";
        last.text += joiner + run.str;
        last.x1 = Math.max(last.x1, x1);
      } else {
        segments.push({ text: run.str, x0: run.x, x1 });
      }
    }
    return {
      y: line.y,
      size: line.size,
      segments: segments
        .map((segment) => ({ ...segment, text: cleanText(segment.text) }))
        .filter((segment) => segment.text !== ""),
    };
  });
}

function referenceCount(lines: readonly Line[]): number {
  const counts = new Map<number, number>();
  for (const line of lines) {
    const n = line.segments.length;
    if (n >= 2) counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  let best = 0;
  let bestFrequency = 0;
  for (const [n, frequency] of counts) {
    if (frequency > bestFrequency || (frequency === bestFrequency && n > best)) {
      best = n;
      bestFrequency = frequency;
    }
  }
  return best;
}

/** Column x ranges: union of the reference lines' segment ranges, left to right. */
export function findColumns(lines: readonly Line[]): [number, number][] {
  const count = referenceCount(lines);
  if (count < 2) return [];
  const ranges = lines
    .filter((line) => line.segments.length === count)
    .flatMap((line) => line.segments.map((s): [number, number] => [s.x0, s.x1]))
    .sort((a, b) => a[0] - b[0]);
  const columns: [number, number][] = [];
  for (const [x0, x1] of ranges) {
    const last = columns.at(-1);
    if (last && x0 <= last[1]) last[1] = Math.max(last[1], x1);
    else columns.push([x0, x1]);
  }
  return columns;
}

function columnOf(segment: Segment, columns: readonly [number, number][]): number {
  let best = 0;
  let bestScore = -Infinity;
  columns.forEach(([x0, x1], index) => {
    const overlap = Math.min(segment.x1, x1) - Math.max(segment.x0, x0);
    // No overlap: prefer the nearest column (negative distance).
    const score =
      overlap > 0
        ? overlap
        : -Math.min(
            Math.abs(segment.x0 - x1),
            Math.abs(segment.x1 - x0),
            Math.abs(segment.x0 - x0),
          );
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  });
  return best;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

interface PageRows {
  rows: string[][];
  found: boolean;
}

function pageRows(lines: readonly Line[], options: PdfTableOptions): PageRows {
  const columns = findColumns(lines);
  if (columns.length < 2) {
    return {
      found: false,
      rows: options.keepOtherText
        ? lines.map((line) => [line.segments.map((s) => s.text).join(" ")])
        : [],
    };
  }
  // Lines with at least half the columns filled belong to the table; two-part title lines
  // ("Bank name ... Account 1234") above a wide table do not.
  const minCells = Math.max(2, Math.ceil(columns.length / 2));
  const tableIndexes = lines.flatMap((line, i) => (line.segments.length >= minCells ? [i] : []));
  const first = tableIndexes[0]!;
  const pitches = tableIndexes
    .slice(1)
    .map((index, k) => lines[index]!.y - lines[tableIndexes[k]!]!.y);
  const pitch = median(pitches);
  const full = referenceCount(lines);
  const isWrapGap = (gap: number, size: number) =>
    gap < Math.max(pitch * 0.85, size * 1.05) && gap < size * 1.6;
  // Wrapped text of the last row sits just under it.
  let last = tableIndexes.at(-1)!;
  while (
    options.joinWrapped &&
    last + 1 < lines.length &&
    lines[last + 1]!.segments.length < minCells &&
    isWrapGap(lines[last + 1]!.y - lines[last]!.y, lines[last + 1]!.size)
  ) {
    last++;
  }

  const rows: string[][] = [];
  let previous: { line: Line; cells: string[]; filled: number } | null = null;
  lines.forEach((line, i) => {
    if (i < first || i > last) {
      if (options.keepOtherText) rows.push([line.segments.map((s) => s.text).join(" ")]);
      previous = null;
      return;
    }
    const cells: string[] = Array.from({ length: columns.length }, () => "");
    for (const segment of line.segments) {
      const c = columnOf(segment, columns);
      cells[c] = cells[c] ? `${cells[c]} ${segment.text}` : segment.text;
    }
    const filled = cells.filter((cell) => cell !== "").length;
    const gap = previous ? line.y - previous.line.y : Infinity;
    const wrapped =
      options.joinWrapped &&
      previous !== null &&
      filled < full &&
      filled <= previous.filled &&
      isWrapGap(gap, line.size);
    if (wrapped && previous) {
      cells.forEach((cell, c) => {
        if (cell) previous!.cells[c] = previous!.cells[c] ? `${previous!.cells[c]} ${cell}` : cell;
      });
      // Several wrapped lines in a row each sit one line under the previous one.
      previous.line = line;
      return;
    }
    rows.push(cells);
    previous = { line, cells, filled };
  });
  return { found: true, rows };
}

export function extractTables(
  pages: readonly PageText[],
  options: PdfTableOptions = defaultPdfTableOptions,
): PdfTableResult {
  const rows: string[][] = [];
  let tablePages = 0;
  let emptyPages = 0;
  let header: string | null = null;
  pages.forEach((page, index) => {
    const lines = groupLines(page.runs);
    if (lines.length === 0) {
      emptyPages++;
      return;
    }
    const result = pageRows(lines, options);
    if (result.found) tablePages++;
    for (const row of result.rows) {
      const key = row.join("\u0000");
      if (row.length > 1) {
        if (header === null) header = key;
        else if (options.dropRepeatedHeader && key === header) continue;
      }
      rows.push(options.pageColumn ? [String(index + 1), ...row] : row);
    }
  });
  const width = Math.max(0, ...rows.map((row) => row.length));
  const rectangle = rows.map((row) => [...row, ...Array<string>(width - row.length).fill("")]);
  // Name the page column when the first row is the table header.
  const first = rectangle[0];
  if (
    options.pageColumn &&
    first &&
    first
      .slice(1)
      .join(" ")
      .startsWith(header ?? "")
  ) {
    first[0] = "Page";
  }
  return { rows: rectangle, tablePages, emptyPages };
}

/** pdf.js text item, as far as this module needs it. */
export interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

/**
 * Moves pdf.js text items to top-down page coordinates with the page viewport transform
 * (handles crop box offsets and page rotation). Rotated text is skipped.
 */
export function runsFromItems(
  items: readonly PdfTextItem[],
  viewport: readonly number[],
): TextRun[] {
  const [va, vb, vc, vd, ve, vf] = viewport as [number, number, number, number, number, number];
  const runs: TextRun[] = [];
  for (const item of items) {
    const [a, b, c, d, e, f] = item.transform as [number, number, number, number, number, number];
    // Text not drawn left to right on its line (vertical or rotated labels).
    if (Math.abs(b) > Math.abs(a) * 0.1 || Math.abs(c) > Math.abs(d) * 0.1) continue;
    const ta = va * a + vc * b;
    const td = vb * c + vd * d;
    const x = va * e + vc * f + ve;
    const y = vb * e + vd * f + vf;
    const scaleX = Math.hypot(ta, vb * a + vd * b) / Math.max(Math.hypot(a, b), 1e-9);
    runs.push({
      str: item.str,
      x,
      y,
      width: item.width * scaleX,
      height: Math.abs(td) || item.height,
    });
  }
  return runs;
}
