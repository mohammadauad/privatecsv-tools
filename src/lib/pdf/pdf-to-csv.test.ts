import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { buildPdf } from "./csv-to-pdf";
import {
  defaultPdfTableOptions,
  extractTables,
  groupLines,
  runsFromItems,
  type PageText,
  type PdfTextItem,
} from "./pdf-to-csv";

async function readPages(data: Uint8Array): Promise<PageText[]> {
  const doc = await getDocument({ data, useSystemFonts: false }).promise;
  const pages: PageText[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale: 1, rotation: 0 });
    const content = await page.getTextContent();
    const items = content.items.filter((item): item is PdfTextItem & typeof item => "str" in item);
    pages.push({ runs: runsFromItems(items, viewport.transform) });
  }
  return pages;
}

const run = (str: string, x: number, y: number, size = 10) => ({
  str,
  x,
  y,
  width: str.length * size * 0.5,
  height: size,
});

describe("groupLines", () => {
  it("joins runs of one word gap and splits at column gaps", () => {
    const lines = groupLines([
      run("Hello", 10, 100),
      run("world", 38, 100.5),
      run("42", 200, 100),
      run("next", 10, 120),
    ]);
    expect(lines.map((line) => line.segments.map((s) => s.text))).toEqual([
      ["Hello world", "42"],
      ["next"],
    ]);
  });

  it("joins glyph-by-glyph runs without adding spaces", () => {
    const lines = groupLines([run("A", 10, 50), run("B", 15, 50), run("C", 20, 50)]);
    expect(lines[0]!.segments[0]!.text).toBe("ABC");
  });
});

describe("extractTables", () => {
  it("assigns cells to columns, leaves empty cells blank and joins wrapped lines", () => {
    const page: PageText = {
      runs: [
        run("Report", 10, 20, 14),
        run("Name", 10, 60),
        run("City", 120, 60),
        run("Amount", 220, 60),
        run("Ana", 10, 80),
        run("Madrid", 120, 80),
        run("120", 235, 80),
        run("Liam", 10, 100),
        run("9.5", 240, 100),
        run("Kenji", 10, 120),
        run("Osaka", 120, 120),
        run("Prefecture", 120, 131),
        run("1250", 230, 120),
        run("Page 1", 100, 300, 8),
      ],
    };
    expect(extractTables([page]).rows).toEqual([
      ["Name", "City", "Amount"],
      ["Ana", "Madrid", "120"],
      ["Liam", "", "9.5"],
      ["Kenji", "Osaka Prefecture", "1250"],
    ]);
    expect(extractTables([page], { ...defaultPdfTableOptions, keepOtherText: true }).rows).toEqual([
      ["Report", "", ""],
      ["Name", "City", "Amount"],
      ["Ana", "Madrid", "120"],
      ["Liam", "", "9.5"],
      ["Kenji", "Osaka Prefecture", "1250"],
      ["Page 1", "", ""],
    ]);
  });

  it("counts pages without text", () => {
    expect(extractTables([{ runs: [] }])).toEqual({ rows: [], tablePages: 0, emptyPages: 1 });
  });
});

describe("PDF files", () => {
  it("reads back a table written by the CSV to PDF converter", async () => {
    const rows = [
      ["name", "city", "amount"],
      ...Array.from({ length: 90 }, (_, i) => [
        `Person ${i + 1}`,
        i % 2 ? "Lyon" : "New York",
        `${i * 3}.5`,
      ]),
    ];
    const pdf = buildPdf(
      rows,
      {
        hasHeader: true,
        orientation: "auto",
        pageSize: "a4",
        title: "Customers",
        pageNumbers: true,
      },
      null,
    );
    expect(pdf.pages).toBeGreaterThan(1);
    const result = extractTables(await readPages(new Uint8Array(pdf.pdf)));
    expect(result.rows).toEqual(rows);
    expect(result.tablePages).toBe(pdf.pages);
  });

  it("extracts the sample bank statement", async () => {
    const pages = await readPages(
      new Uint8Array(readFileSync("public/samples/bank-statement.pdf")),
    );
    const { rows } = extractTables(pages);
    expect(rows[0]).toEqual(["Date", "Description", "Debit", "Credit", "Balance"]);
    expect(rows).toHaveLength(13);
    expect(rows[1]).toEqual([
      "11/03/2026",
      "Opening deposit - Client invoice 1042",
      "",
      "2,500.00",
      "3,742.18",
    ]);
    expect(rows[4]).toEqual([
      "11/07/2026",
      "AMAZON MARKETPLACE PMTS AMZN.COM/BILL WA Order 113-5550192-8841",
      "84.99",
      "",
      "2,450.44",
    ]);
    expect(rows[12]).toEqual(["11/30/2026", "Interest", "", "1.27", "6,089.61"]);

    const withPages = extractTables(pages, { ...defaultPdfTableOptions, pageColumn: true }).rows;
    expect(withPages[0]![0]).toBe("Page");
    expect(withPages.at(-1)![0]).toBe("2");
  });
});
