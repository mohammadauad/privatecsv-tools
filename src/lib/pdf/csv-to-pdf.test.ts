import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  autoLayout,
  buildPdf,
  needsUnicodeFont,
  unsupportedCharacters,
  type CsvToPdfOptions,
} from "./csv-to-pdf";
import { getTool } from "@/lib/tools/registry";

const options: CsvToPdfOptions = {
  hasHeader: true,
  orientation: "auto",
  pageSize: "a4",
  title: "",
  pageNumbers: true,
};

const fonts = {
  regular: readFileSync("public/fonts/LiberationSans-Regular.ttf").toString("base64"),
  bold: readFileSync("public/fonts/LiberationSans-Bold.ttf").toString("base64"),
};

async function pdfText(pdf: ArrayBuffer): Promise<{ pages: number; text: string[] }> {
  const doc = await getDocument({ data: new Uint8Array(pdf), useSystemFonts: false }).promise;
  const text: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    text.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
  }
  return { pages: doc.numPages, text };
}

describe("autoLayout", () => {
  it("turns wide tables to landscape and shrinks the font", () => {
    expect(autoLayout(3, "auto")).toMatchObject({ orientation: "portrait", fontSize: 10 });
    expect(autoLayout(9, "auto")).toMatchObject({ orientation: "landscape", fontSize: 8 });
    expect(autoLayout(9, "portrait").orientation).toBe("portrait");
    expect(autoLayout(25, "auto").horizontalBreak).toBe(true);
  });
});

describe("font choice", () => {
  it("needs the Unicode font only beyond Latin-1", () => {
    expect(needsUnicodeFont([["Café", "Zoë", "£5"]])).toBe(false);
    expect(needsUnicodeFont([["Łódź"]])).toBe(true);
    expect(needsUnicodeFont([["€"]])).toBe(true);
  });

  it("flags scripts the bundled font cannot draw", () => {
    expect(unsupportedCharacters([["Kraków", "Москва", "Αθήνα", "€"]])).toBe(false);
    expect(unsupportedCharacters([["東京"]])).toBe(true);
  });
});

describe("buildPdf", () => {
  it("writes the header and rows, with page numbers", async () => {
    const result = buildPdf(
      [
        ["name", "city"],
        ["Ana", "Madrid"],
        ["Zoë", "Lyon"],
      ],
      { ...options, title: "Customers" },
      null,
    );
    expect(result.columns).toEqual(["name", "city"]);
    expect(result.orientation).toBe("portrait");
    const { pages, text } = await pdfText(result.pdf);
    expect(pages).toBe(1);
    expect(text[0]).toContain("Customers");
    expect(text[0]).toContain("Zoë");
    expect(text[0]).toContain("Page 1 of 1");
  });

  it("repeats the header on every page of a long table", async () => {
    const rows = [["id", "value"], ...Array.from({ length: 200 }, (_, i) => [`${i + 1}`, "x"])];
    const result = buildPdf(rows, options, null);
    expect(result.pages).toBeGreaterThan(2);
    const { text } = await pdfText(result.pdf);
    for (const page of text) expect(page).toMatch(/\bid\b.*\bvalue\b/);
    expect(text.at(-1)).toContain("200");
  });

  it("draws Central European, Greek and Cyrillic text with the embedded font", async () => {
    const result = buildPdf(
      [
        ["city", "price"],
        ["Łódź", "€12"],
        ["Москва", "Αθήνα"],
      ],
      options,
      fonts,
    );
    const { text } = await pdfText(result.pdf);
    expect(text[0]).toContain("Łódź");
    expect(text[0]).toContain("€12");
    expect(text[0]).toContain("Москва");
    expect(text[0]).toContain("Αθήνα");
  });

  it("names columns without a header row", () => {
    const result = buildPdf([["1", "2", "3"]], { ...options, hasHeader: false }, null);
    expect(result.columns).toEqual(["Column 1", "Column 2", "Column 3"]);
  });
});

describe("tool page example", () => {
  it("csv-to-pdf matches the PDF text", async () => {
    const { input, output } = getTool("csv-to-pdf")!.example;
    const rows = input.code.split("\n").map((line) => line.split(","));
    const result = buildPdf(rows, { ...options, title: "Customers" }, null);
    const { pages, text } = await pdfText(result.pdf);
    expect(pages).toBe(1);
    for (const line of output.code.split("\n")) {
      for (const value of line.split(" | ")) expect(text[0]).toContain(value);
    }
  });
});
