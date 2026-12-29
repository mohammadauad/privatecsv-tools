import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  MERGE_READ_OPTIONS,
  mergeWorkbooks,
  uniqueSheetName,
  type MergeExcelOptions,
} from "./merge";

function book(sheets: Record<string, unknown[][]>): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows, { cellDates: true }), name);
  return wb;
}

const reopen = (wb: XLSX.WorkBook) =>
  XLSX.read(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }), MERGE_READ_OPTIONS);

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

  describe.each(["stack", "sheets"] as const)("cells in %s mode", (mode) => {
    const mergeCells = (cells: XLSX.CellObject[], date1904 = false, textTable = false) => {
      const source = XLSX.utils.book_new();
      const header = cells.map((_, i): XLSX.CellObject => ({ t: "s", v: `h${i}` }));
      XLSX.utils.book_append_sheet(source, XLSX.utils.aoa_to_sheet([header, cells]), "S");
      if (date1904) source.Workbook = { WBProps: { date1904: true } };
      const workbook = textTable ? source : reopen(source);
      const options = { ...stack, mode, addSourceColumn: false };
      const result = reopen(
        mergeWorkbooks([{ fileName: "a.xlsx", workbook, textTable }], options).workbook,
      );
      const sheet = result.Sheets[result.SheetNames[0]!]!;
      return cells.map((_, i) => sheet[`${XLSX.utils.encode_col(i)}2`] as XLSX.CellObject);
    };

    it("keeps dates, times, durations and number formats", () => {
      const cells: XLSX.CellObject[] = [
        { t: "n", v: 45306, z: "dd/mm/yyyy" },
        { t: "n", v: 45306.4375, z: "dd/mm/yyyy hh:mm" },
        { t: "n", v: 0.3541666666666667, z: "hh:mm" },
        { t: "n", v: 1.1041666666666667, z: "[h]:mm" },
        { t: "n", v: 0.125, z: "0.0%" },
        { t: "n", v: 123, z: "00000" },
      ];
      const merged = mergeCells(cells);
      expect(merged.map((cell) => cell.v)).toEqual(cells.map((cell) => cell.v));
      expect(merged.map((cell) => cell.w)).toEqual([
        "15/01/2024",
        "15/01/2024 10:30",
        "08:30",
        "26:30",
        "12.5%",
        "00123",
      ]);
    });

    it("moves dates of the 1904 system, but not times and durations", () => {
      const merged = mergeCells(
        [
          { t: "n", v: 43844, z: "dd/mm/yyyy" },
          { t: "n", v: 0.5, z: "hh:mm" },
          { t: "n", v: 1.5, z: "[h]:mm" },
        ],
        true,
      );
      expect(merged.map((cell) => cell.w)).toEqual(["15/01/2024", "12:00", "36:00"]);
    });

    it("keeps codes and dates of text tables as written", () => {
      const merged = mergeCells(
        [
          { t: "n", v: 123, w: "00123" },
          { t: "n", v: 45355, w: "03/04/2024", z: "m/d/yy" },
          { t: "n", v: 5, w: "5" },
        ],
        false,
        true,
      );
      expect(merged.map((cell) => cell.v)).toEqual(["00123", "03/04/2024", 5]);
    });
  });

  it("ignores columns that only carry formatting", () => {
    const styled = book({ S: [["Order"], ["SO-1"]] });
    styled.Sheets.S!["!ref"] = "A1:F20";
    const result = mergeWorkbooks([{ fileName: "a.xlsx", workbook: styled }], stack);
    expect(rowsOf(result.workbook, "Merged")).toEqual([
      ["Order", "source_file"],
      ["SO-1", "a.xlsx"],
    ]);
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
