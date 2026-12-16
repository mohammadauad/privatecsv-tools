import { describe, expect, it } from "vitest";
import {
  escapeMarkdownCell,
  parseMarkdownTables,
  stripInlineMarkdown,
  toMarkdown,
} from "./markdown";
import { escapeTsvValue, rowsToTsv, unescapeTsvValue } from "./tsv";

const rows = [
  ["Product", "Price", "Note"],
  ["Desk lamp", "24.90", "LED | warm"],
  ["Office chair", "149.00", "Line 1\nLine 2"],
];

describe("toMarkdown", () => {
  it("pads columns, right-aligns numbers and escapes pipes and line breaks", () => {
    expect(toMarkdown(rows, { hasHeader: true, align: "auto", pretty: true })).toBe(
      [
        "| Product      |  Price | Note             |",
        "| ------------ | -----: | ---------------- |",
        "| Desk lamp    |  24.90 | LED \\| warm      |",
        "| Office chair | 149.00 | Line 1<br>Line 2 |",
        "",
      ].join("\n"),
    );
  });

  it("writes compact tables and generic headers", () => {
    expect(toMarkdown([["a", "b"]], { hasHeader: false, align: "none", pretty: false })).toBe(
      "| Column 1 | Column 2 |\n| --- | --- |\n| a | b |\n",
    );
  });

  it("escapes backslashes before pipes", () => {
    expect(escapeMarkdownCell("C:\\temp | x")).toBe("C:\\\\temp \\| x");
  });
});

describe("parseMarkdownTables", () => {
  it("reads every table of a document, with or without outer pipes", () => {
    const doc = [
      "# Prices",
      "",
      "| Product | Price |",
      "|:--------|------:|",
      "| **Desk lamp** | 24.90 |",
      "| [Chair](https://example.com) | 149 |",
      "",
      "Some text with a | pipe.",
      "",
      "Name | Escaped",
      "--- | ---",
      "Ana | a \\| b",
      "Ben | `code` and <br>break",
    ].join("\n");
    const tables = parseMarkdownTables(doc, true);
    expect(tables).toHaveLength(2);
    expect(tables[0]!.label).toBe("Table 1: Prices");
    expect(tables[0]!.rows).toEqual([
      ["Product", "Price"],
      ["Desk lamp", "24.90"],
      ["Chair", "149"],
    ]);
    expect(tables[1]!.label).toBe("Table 2 (line 10)");
    expect(tables[1]!.rows).toEqual([
      ["Name", "Escaped"],
      ["Ana", "a | b"],
      ["Ben", "code and \nbreak"],
    ]);
  });

  it("keeps formatting when asked and pads short rows", () => {
    const [table] = parseMarkdownTables("| a | b |\n|---|---|\n| **x** |\n", false);
    expect(table!.rows).toEqual([
      ["a", "b"],
      ["**x**", ""],
    ]);
  });

  it("round-trips its own output", () => {
    const md = toMarkdown(rows, { hasHeader: true, align: "auto", pretty: true });
    expect(parseMarkdownTables(md, true)[0]!.rows).toEqual(rows);
  });
});

describe("stripInlineMarkdown", () => {
  it("keeps snake_case and plain asterisks", () => {
    expect(stripInlineMarkdown("user_id and 2 * 3")).toBe("user_id and 2 * 3");
    expect(stripInlineMarkdown("_italic_ *em* ~~old~~ &amp; &#233;")).toBe("italic em old & é");
  });
});

describe("TSV", () => {
  const tricky = [
    ["id", "text"],
    ["1", "tab\there"],
    ["2", 'line\nbreak "quoted"'],
  ];

  it("quotes values like Excel and Google Sheets", () => {
    expect(rowsToTsv(tricky, "quote")).toBe(
      'id\ttext\r\n1\t"tab\there"\r\n2\t"line\nbreak ""quoted"""',
    );
  });

  it("replaces or escapes tabs and line breaks", () => {
    expect(rowsToTsv(tricky, "space")).toBe('id\ttext\r\n1\ttab here\r\n2\tline break "quoted"');
    expect(rowsToTsv(tricky, "escape")).toBe(
      'id\ttext\r\n1\ttab\\there\r\n2\tline\\nbreak "quoted"',
    );
  });

  it("unescapes database-style values", () => {
    expect(unescapeTsvValue(escapeTsvValue("a\tb\\c\nd"))).toBe("a\tb\\c\nd");
  });
});
