import { readFileSync } from "node:fs";
import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { getTool } from "@/lib/tools/registry";
import { scalarToText, toJsonValue } from "./cells";
import { mergeWorkbooks } from "./merge";

// The Numbers pages show the sample file public/samples/budget.numbers; their examples must match
// what the Excel to CSV worker produces from it (same reading code as the worker).

function sampleCsv(): string {
  const data = readFileSync("public/samples/budget.numbers");
  const workbook = XLSX.read(data, { type: "buffer", cellDates: true, dense: true });
  expect(workbook.SheetNames).toEqual(["November"]);
  const rows = XLSX.utils
    .sheet_to_json<unknown[]>(workbook.Sheets.November!, {
      header: 1,
      raw: true,
      defval: null,
      blankrows: false,
    })
    .map((row) => row.map((cell) => scalarToText(toJsonValue(cell), "upper")));
  return Papa.unparse(rows).replace(/\r\n/g, "\n");
}

describe("Numbers tool examples", () => {
  it.each(["numbers-to-csv", "numbers-to-excel"])("%s matches the sample file", (slug) => {
    const { output } = getTool(slug)!.example;
    expect(sampleCsv().startsWith(output.code + "\n")).toBe(true);
  });
});

describe("Excel merge and XLS examples", () => {
  it("merge-excel-files", () => {
    const { input, output } = getTool("merge-excel-files")!.example;
    const inputs = input.code.split("\n\n").map((block) => {
      const [fileName, ...lines] = block.split("\n");
      const rows = Papa.parse<string[]>(lines.join("\n"), { dynamicTyping: true }).data;
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Sheet1");
      return { fileName: fileName!, workbook };
    });
    const result = mergeWorkbooks(inputs, {
      mode: "stack",
      sheets: "first",
      hasHeader: true,
      addSourceColumn: true,
    });
    const csv = XLSX.utils.sheet_to_csv(result.workbook.Sheets.Merged!);
    expect(csv).toBe(output.code);
  });

  it("excel-to-csv reads an .xls file: matches the sample file", () => {
    const workbook = XLSX.read(readFileSync("public/samples/sales.xls"), {
      type: "buffer",
      cellDates: true,
      dense: true,
    });
    const rows = XLSX.utils
      .sheet_to_json<unknown[]>(workbook.Sheets.Invoices!, { header: 1, raw: true, defval: null })
      .map((row) => row.map((cell) => scalarToText(toJsonValue(cell), "upper")));
    const csv = Papa.unparse(rows).replace(/\r\n/g, "\n");
    expect(csv).toContain(
      "Invoice,Date,Customer,Amount,Paid\nINV-1001,2024-03-04,Acme Corp,1250,TRUE\nINV-1002,2024-03-11,Müller GmbH,980.5,FALSE\n",
    );
  });
});
