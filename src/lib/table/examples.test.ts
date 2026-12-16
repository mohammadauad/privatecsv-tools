// @vitest-environment happy-dom
import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { getTool } from "@/lib/tools/registry";
import { parseHtmlTables, toHtmlTable } from "./html";
import { parseMarkdownTables, toMarkdown } from "./markdown";
import { rowsToTsv } from "./tsv";

// The examples shown on the tool pages must match what the code produces.
const example = (slug: string) => getTool(slug)!.example;
const csv = (text: string, delimiter = ",") => Papa.parse<string[]>(text, { delimiter }).data;
const unparse = (rows: string[][]) => Papa.unparse(rows, { newline: "\n" });

describe("text table page examples", () => {
  it("tsv-to-csv", () => {
    const { input, output } = example("tsv-to-csv");
    expect(unparse(csv(input.code, "\t"))).toBe(output.code);
  });

  it("csv-to-tsv", () => {
    const { input, output } = example("csv-to-tsv");
    expect(rowsToTsv(csv(input.code), "quote").replace(/\r\n/g, "\n")).toBe(output.code);
  });

  it("csv-to-markdown", () => {
    const { input, output } = example("csv-to-markdown");
    expect(
      toMarkdown(csv(input.code), { hasHeader: true, align: "auto", pretty: true }).trimEnd(),
    ).toBe(output.code);
  });

  it("markdown-to-csv", () => {
    const { input, output } = example("markdown-to-csv");
    expect(unparse(parseMarkdownTables(input.code, true)[0]!.rows)).toBe(output.code);
  });

  it("html-table-to-csv", () => {
    const { input, output } = example("html-table-to-csv");
    const doc = new DOMParser().parseFromString(input.code, "text/html");
    expect(unparse(parseHtmlTables(doc)[0]!.rows)).toBe(output.code);
  });

  it("csv-to-html", () => {
    const { input, output } = example("csv-to-html");
    expect(
      toHtmlTable(csv(input.code), { hasHeader: true, fullPage: false, title: "" }).trimEnd(),
    ).toBe(output.code);
  });
});
