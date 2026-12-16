import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { mergeWorkbooks, uniqueSheetName, type MergeExcelOptions } from "./merge";

function book(sheets: Record<string, unknown[][]>): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows, { cellDates: true }), name);
  return wb;
}

const rowsOf = (wb: XLSX.WorkBook, name: string) =>
  XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name]!, { header: 1, defval: null });

const january = book({
  Sales: [
    ["Order", "Region", "Total"],
    ["SO-1", "North", 120],
    ["SO-2", "South", 80.5],
  ],
  Notes: [["Checked"]],
});
const february = book({
  Sales: [
    ["Region", "Order", "Total", "Discount"],
    ["East", "SO-3", 42, 5],
  ],
});
const inputs = [
  { fileName: "january.xlsx", workbook: january },
  { fileName: "february.xlsx", workbook: february },
];

const stack: MergeExcelOptions = {
  mode: "stack",
  sheets: "first",
  hasHeader: true,
  addSourceColumn: true,
};

describe("mergeWorkbooks", () => {
  it("stacks rows and matches columns by header name", () => {
    const result = mergeWorkbooks(inputs, stack);
    expect(result.sheetNames).toEqual(["Merged"]);
    expect(result.rows).toBe(3);
    expect(rowsOf(result.workbook, "Merged")).toEqual([
      ["Order", "Region", "Total", "Discount", "source_file"],
      ["SO-1", "North", 120, null, "january.xlsx"],
      ["SO-2", "South", 80.5, null, "january.xlsx"],
      ["SO-3", "East", 42, 5, "february.xlsx"],
    ]);
    expect(result.notes[0]).toMatch(/do not all have the same columns/);
  });

  it("appends rows as they are without a header", () => {
    const result = mergeWorkbooks(inputs, { ...stack, hasHeader: false, addSourceColumn: false });
    expect(rowsOf(result.workbook, "Merged")).toHaveLength(5);
    expect(result.rows).toBe(5);
  });

  it("puts each file in its own tab, with unique names", () => {
    const result = mergeWorkbooks([...inputs, { fileName: "january.xlsx", workbook: february }], {
      ...stack,
      mode: "sheets",
    });
    expect(result.sheetNames).toEqual(["january", "february", "january (2)"]);
    expect(rowsOf(result.workbook, "february")[1]).toEqual(["East", "SO-3", 42, 5]);
  });

  it("can take every sheet of every file", () => {
    const tabs = mergeWorkbooks(inputs, { ...stack, mode: "sheets", sheets: "all" });
    expect(tabs.sheetNames).toEqual(["january - Sales", "january - Notes", "february"]);
    const stacked = mergeWorkbooks(inputs, { ...stack, sheets: "all" });
    expect(rowsOf(stacked.workbook, "Merged").map((row) => row.at(-1))).toEqual([
      "source_file",
      "january.xlsx / Sales",
      "january.xlsx / Sales",
      "february.xlsx",
    ]);
  });

  it("keeps dates as dates", () => {
    const dated = book({ S: [["When"], [new Date(Date.UTC(2026, 10, 25))]] });
    const result = mergeWorkbooks([{ fileName: "a.xlsx", workbook: dated }], stack);
    const cell = result.workbook.Sheets.Merged!.A2 as XLSX.CellObject;
    expect(cell.t === "d" || cell.t === "n").toBe(true);
    expect(cell.z).toBe("yyyy-mm-dd");
  });

  it("rejects files without data", () => {
    expect(() =>
      mergeWorkbooks([{ fileName: "e.xlsx", workbook: book({ S: [] }) }], stack),
    ).toThrow(/no data/);
  });
});

describe("uniqueSheetName", () => {
  it("removes forbidden characters and keeps 31 characters", () => {
    const used = new Set<string>();
    expect(uniqueSheetName("Q1/Q2 [draft]: sales?", used)).toBe("Q1 Q2  draft   sales");
    expect(uniqueSheetName("A".repeat(40), used)).toBe("A".repeat(31));
    expect(uniqueSheetName("a".repeat(40), used)).toBe(`${"a".repeat(27)} (2)`);
    expect(uniqueSheetName("", used)).toBe("Sheet");
  });
});
