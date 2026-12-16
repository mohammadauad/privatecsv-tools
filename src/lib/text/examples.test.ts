import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { getTool, type ToolDefinition } from "@/lib/tools/registry";
import { columnToList } from "./list";
import { detectLayout, parseText, rectangle, rowsToText } from "./txt";

// The examples shown on the TXT tool pages must match what the code produces.

function example(slug: string): ToolDefinition["example"] {
  const tool = getTool(slug);
  if (!tool) throw new Error(`Unknown tool ${slug}`);
  return tool.example;
}

const lf = (text: string) => text.replace(/\r\n/g, "\n");

describe("TXT tool examples", () => {
  it("txt-to-csv", () => {
    const { input, output } = example("txt-to-csv");
    const rows = rectangle(parseText(input.code, detectLayout(input.code), { trim: true }));
    expect(lf(Papa.unparse(rows))).toBe(output.code);
  });

  it("csv-to-txt", () => {
    const { input, output } = example("csv-to-txt");
    const rows = Papa.parse<string[]>(input.code, { skipEmptyLines: "greedy" }).data;
    expect(lf(rowsToText(rows, { format: "fixed", separator: "", underlineHeader: true }))).toBe(
      output.code,
    );
  });
});

describe("list tool example", () => {
  it("column-to-comma-separated-list", () => {
    const { input, output } = getTool("column-to-comma-separated-list")!.example;
    const result = columnToList(input.code, {
      separator: ", ",
      quote: "single",
      wrap: "parentheses",
      perLine: 0,
      trim: true,
      skipEmpty: true,
      unique: true,
      ignoreCase: false,
      sort: "none",
    });
    expect(result.text).toBe(output.code);
  });
});
