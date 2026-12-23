import { describe, expect, it } from "vitest";
import {
  columnWidths,
  EXCEL_MAX_CELL_CHARS,
  fitExcelCell,
  formatExcelDate,
  scalarToText,
  toJsonValue,
  toSheetName,
  uniqueKeys,
} from "./cells";

describe("toSheetName", () => {
  it("removes forbidden characters and limits the length", () => {
    expect(toSheetName("sales/2024: Q1?")).toBe("sales 2024  Q1");
    expect(toSheetName("a".repeat(40))).toHaveLength(31);
    expect(toSheetName("'quoted'")).toBe("quoted");
    expect(toSheetName("[]")).toBe("Sheet1");
  });
});

describe("columnWidths", () => {
  it("fits the longest value within 6 to 50 characters", () => {
    expect(
      columnWidths([
        ["id", "description", null],
        [1, "x".repeat(80), "abcdefghij"],
      ]),
    ).toEqual([6, 50, 11]);
  });
});

describe("scalarToText", () => {
  it("writes empty cells as empty text and booleans in the requested case", () => {
    expect(scalarToText(null)).toBe("");
    expect(scalarToText(true)).toBe("true");
    expect(scalarToText(false, "upper")).toBe("FALSE");
    expect(scalarToText(24.9)).toBe("24.9");
  });
});

describe("formatExcelDate", () => {
  it("keeps the calendar day in any time zone", () => {
    expect(formatExcelDate(new Date(2024, 0, 15))).toBe("2024-01-15");
  });

  it("includes the time when it is not midnight", () => {
    expect(formatExcelDate(new Date(2024, 0, 15, 13, 45, 30))).toBe("2024-01-15T13:45:30");
  });
});

describe("toJsonValue", () => {
  it("drops binary floating-point noise, as Excel does (15 significant digits)", () => {
    expect(toJsonValue(298.79999999999995)).toBe(298.8);
    expect(toJsonValue(0.1 + 0.2)).toBe(0.3);
    expect(toJsonValue(1234567890123456)).toBe(1234567890123456);
    expect(toJsonValue(-0.000001234)).toBe(-0.000001234);
    expect(toJsonValue(1e21)).toBe(1e21);
  });

  it("passes scalars through and maps empty cells to null", () => {
    expect([3.5, "x", true, undefined, null].map(toJsonValue)).toEqual([
      3.5,
      "x",
      true,
      null,
      null,
    ]);
  });
});

describe("fitExcelCell", () => {
  it("truncates text longer than an Excel cell allows", () => {
    const result = fitExcelCell("a".repeat(EXCEL_MAX_CELL_CHARS + 5));
    expect(result.truncated).toBe(true);
    expect((result.value as string).length).toBe(EXCEL_MAX_CELL_CHARS);
    expect(fitExcelCell(12)).toEqual({ value: 12, truncated: false });
  });
});

describe("uniqueKeys", () => {
  it("names empty headers and de-duplicates repeated ones", () => {
    expect(uniqueKeys(["id", "", "name", "name", null, " id "])).toEqual([
      "id",
      "column2",
      "name",
      "name_2",
      "column5",
      "id_2",
    ]);
  });
});
