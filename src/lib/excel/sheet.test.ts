import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { isTextTable, isUtf8, readSheet, serialToText, SHEET_READ_OPTIONS } from "./sheet";

const FORMATS: [name: string, value: number, format: string, expected: string][] = [
  ["date", 45306, "dd/mm/yyyy", "2024-01-15"],
  ["date and time", 45306.43748842592, "dd/mm/yyyy hh:mm:ss", "2024-01-15T10:29:59"],
  ["rounded up", 45306 + 620 / 1440, "dd/mm/yyyy hh:mm", "2024-01-15T10:20:00"],
  ["time", 0.3541666666666667, "hh:mm:ss", "08:30:00"],
  ["12-hour time", 0.75, "h:mm AM/PM", "18:00:00"],
  ["midnight", 0, "hh:mm", "00:00:00"],
  ["duration", 26.5 / 24, "[h]:mm", "26:30:00"],
  ["1900", 1, "dd/mm/yyyy", "1900-01-01"],
  ["1950", 18264, "dd/mm/yyyy", "1950-01-01"],
];

function workbook(cells: XLSX.CellObject[][]): XLSX.WorkBook {
  const sheet = XLSX.utils.aoa_to_sheet(cells);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "S");
  return book;
}

function reopen(book: XLSX.WorkBook, bookType: "xlsx" | "biff8" | "ods"): XLSX.WorkBook {
  return XLSX.read(XLSX.write(book, { type: "buffer", bookType }), SHEET_READ_OPTIONS);
}

describe("serialToText", () => {
  it.each(FORMATS)("writes a %s", (_name, value, format, expected) => {
    expect(serialToText(value, format)).toBe(expected);
  });

  it("supports the 1904 date system and ignores quoted text in formats", () => {
    expect(serialToText(43844, "dd/mm/yyyy", true)).toBe("2024-01-15");
    expect(serialToText(0.5, '"day" hh:mm')).toBe("12:00:00");
    expect(serialToText(0.5, "[Red]hh:mm")).toBe("12:00:00");
  });
});

describe("readSheet", () => {
  it.each(["xlsx", "biff8", "ods"] as const)("reads dates, times and durations from %s", (type) => {
    const cells = FORMATS.map(([name, v, z]): XLSX.CellObject[] => [
      { t: "s", v: name },
      { t: "n", v, z },
    ]);
    const { rows } = readSheet(reopen(workbook(cells), type), "S");
    expect(rows).toEqual(FORMATS.map(([name, , , expected]) => [name, expected]));
  });

  it("drops empty rows and columns that only carry formatting", () => {
    const book = workbook([
      [{ t: "s", v: "id" }, { t: "s", v: "name" }, { t: "z" }, { t: "z" }],
      [{ t: "z" }, { t: "z" }, { t: "z" }, { t: "z" }],
      [{ t: "n", v: 1 }],
    ]);
    book.Sheets.S!["!ref"] = "A1:H40";
    expect(readSheet(reopen(book, "xlsx"), "S").rows).toEqual([
      ["id", "name"],
      [1, null],
    ]);
  });

  it("counts Excel errors, and writes their text with displayed values", () => {
    const book = reopen(
      workbook([
        [
          { t: "n", v: 1 },
          { t: "e", v: 42, w: "#N/A" },
          { t: "n", v: 2 },
        ],
      ]),
      "xlsx",
    );
    const stored = readSheet(book, "S");
    expect(stored.rows).toEqual([[1, null, 2]]);
    expect(stored.notes[0]).toMatch(/^Cells with an Excel error .*: 1\./);
    expect(readSheet(book, "S", { formatted: true })).toEqual({
      rows: [["1", "#N/A", "2"]],
      notes: [],
    });
  });

  it("reports formulas saved without a result", () => {
    const dense = XLSX.utils.book_new();
    const sheet = {
      "!ref": "A1:C1",
      "!data": [
        [
          { t: "n", v: 1 },
          { t: "z", f: "1+1" },
          { t: "n", v: 2 },
        ],
      ],
    };
    XLSX.utils.book_append_sheet(dense, sheet as unknown as XLSX.WorkSheet, "S");
    const { rows, notes } = readSheet(dense, "S");
    expect(rows).toEqual([[1, null, 2]]);
    expect(notes[0]).toMatch(/^Formulas saved without a result: 1\./);
  });
});

describe("text tables named .xls", () => {
  const read = (text: string) => {
    const data = new TextEncoder().encode(text).buffer as ArrayBuffer;
    expect(isTextTable(data)).toBe(true);
    const book = XLSX.read(data, {
      type: "array",
      ...SHEET_READ_OPTIONS,
      ...(isUtf8(data) ? { codepage: 65001 } : {}),
    });
    return readSheet(book, book.SheetNames[0]!, { textTable: true }).rows;
  };

  it("keeps codes, dates and accents of tab-separated text", () => {
    expect(read("Réf\tDate\tQty\n00123\t03/04/2024\t5\n")).toEqual([
      ["Réf", "Date", "Qty"],
      ["00123", "03/04/2024", 5],
    ]);
  });

  it("keeps codes and dates of an HTML table", () => {
    const html =
      "<html><body><table><tr><th>Réf</th><th>Date</th></tr><tr><td>00123</td><td>03/04/2024</td></tr></table></body></html>";
    expect(read(html)).toEqual([
      ["Réf", "Date"],
      ["00123", "03/04/2024"],
    ]);
  });

  it("does not mistake real workbooks for text", () => {
    for (const bookType of ["xlsx", "biff8", "ods", "xlml"] as const) {
      const data = XLSX.write(workbook([[{ t: "n", v: 1 }]]), { type: "array", bookType });
      expect(isTextTable(data as ArrayBuffer), bookType).toBe(false);
    }
  });
});
