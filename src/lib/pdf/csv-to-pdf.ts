import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";

export interface CsvToPdfOptions {
  hasHeader: boolean;
  orientation: "auto" | "portrait" | "landscape";
  pageSize: "a4" | "letter";
  /** Printed at the top of the first page; empty for none. */
  title: string;
  pageNumbers: boolean;
}

/** Base64 TrueType fonts, needed only when the text goes beyond Latin-1. */
export interface UnicodeFonts {
  regular: string;
  bold: string;
}

export interface PdfResult {
  pdf: ArrayBuffer;
  pages: number;
  columns: string[];
  orientation: "portrait" | "landscape";
  fontSize: number;
}

/** More rows make a PDF nobody prints and take minutes to build in a browser. */
export const PDF_MAX_ROWS = 20_000;
/** Longer cell text is cut so one cell cannot span several pages. */
export const PDF_CELL_CHARS = 1000;
const UNICODE_FONT = "LiberationSans";

/** True when some text needs a font beyond the 14 standard PDF fonts (Latin-1 only). */
export function needsUnicodeFont(rows: string[][]): boolean {
  for (const row of rows) {
    for (const cell of row) {
      if (/[^\u0000-ÿ]/.test(cell)) return true;
    }
  }
  return false;
}

/**
 * Characters the bundled Unicode font cannot draw (scripts such as Arabic, Hebrew or Chinese).
 * Latin, Greek and Cyrillic are covered.
 */
export function unsupportedCharacters(rows: string[][]): boolean {
  const supported = /^[\u0000-ɏͰ-ϿЀ-ӿ -⁯₠-⃏℀-⅏←-⇿∀-⋿]*$/;
  return rows.some((row) => row.some((cell) => !supported.test(cell)));
}

export function autoLayout(columnCount: number, orientation: CsvToPdfOptions["orientation"]) {
  const resolved =
    orientation === "auto" ? (columnCount > 5 ? "landscape" : "portrait") : orientation;
  const fontSize =
    columnCount <= 5
      ? 10
      : columnCount <= 8
        ? 9
        : columnCount <= 12
          ? 8
          : columnCount <= 16
            ? 7
            : 6;
  return { orientation: resolved, fontSize, horizontalBreak: columnCount > 20 } as const;
}

function columnNames(rows: string[][], width: number, hasHeader: boolean): string[] {
  const header = hasHeader ? (rows[0] ?? []) : [];
  return Array.from({ length: width }, (_, i) => {
    const name = (header[i] ?? "").replace(/^﻿/, "").trim();
    return name || `Column ${i + 1}`;
  });
}

function clip(cell: string): string {
  return cell.length > PDF_CELL_CHARS ? `${cell.slice(0, PDF_CELL_CHARS)}…` : cell;
}

/** Lays the rows out as a table over as many pages as needed, header repeated on each page. */
export function buildPdf(
  rows: string[][],
  options: CsvToPdfOptions,
  fonts: UnicodeFonts | null,
  onProgress?: (fraction: number) => void,
): PdfResult {
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const columns = columnNames(rows, width, options.hasHeader);
  const body = (options.hasHeader ? rows.slice(1) : rows).map((row) =>
    Array.from({ length: width }, (_, i) => clip(row[i] ?? "")),
  );
  const layout = autoLayout(width, options.orientation);

  const doc = new jsPDF({
    orientation: layout.orientation,
    unit: "pt",
    format: options.pageSize,
    compress: true,
  });
  let font = "helvetica";
  if (fonts) {
    doc.addFileToVFS(`${UNICODE_FONT}-Regular.ttf`, fonts.regular);
    doc.addFont(`${UNICODE_FONT}-Regular.ttf`, UNICODE_FONT, "normal");
    doc.addFileToVFS(`${UNICODE_FONT}-Bold.ttf`, fonts.bold);
    doc.addFont(`${UNICODE_FONT}-Bold.ttf`, UNICODE_FONT, "bold");
    font = UNICODE_FONT;
  }
  doc.setProperties({ title: options.title || "CSV table", creator: "PrivateCSV" });

  const margin = 36;
  let startY = margin;
  const title = options.title.trim();
  if (title) {
    doc.setFont(font, "bold");
    doc.setFontSize(14);
    doc.text(title, margin, margin + 10);
    startY = margin + 24;
  }

  let lastRow = 0;
  autoTable(doc, {
    didDrawCell(data) {
      if (data.section === "body" && data.column.index === 0) lastRow = data.row.index;
    },
    didDrawPage() {
      if (body.length > 0) onProgress?.(Math.min(1, (lastRow + 1) / body.length));
    },
    head: width > 0 ? [columns] : undefined,
    body,
    startY,
    margin: {
      top: margin,
      right: margin,
      bottom: margin + (options.pageNumbers ? 12 : 0),
      left: margin,
    },
    theme: "grid",
    showHead: "everyPage",
    horizontalPageBreak: layout.horizontalBreak,
    horizontalPageBreakRepeat: layout.horizontalBreak ? 0 : undefined,
    styles: {
      font,
      fontSize: layout.fontSize,
      cellPadding: 3,
      overflow: "linebreak",
      valign: "top",
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
      textColor: [30, 41, 59],
    },
    headStyles: { font, fontStyle: "bold", fillColor: [241, 245, 249], textColor: [15, 23, 42] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  const pages = doc.getNumberOfPages();
  if (options.pageNumbers) {
    doc.setFont(font, "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    for (let page = 1; page <= pages; page++) {
      doc.setPage(page);
      const { width: pageWidth, height: pageHeight } = doc.internal.pageSize;
      doc.text(`Page ${page} of ${pages}`, pageWidth - margin, pageHeight - margin / 2, {
        align: "right",
      });
    }
  }

  return {
    pdf: doc.output("arraybuffer"),
    pages,
    columns,
    orientation: layout.orientation,
    fontSize: layout.fontSize,
  };
}
