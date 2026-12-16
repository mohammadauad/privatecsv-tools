import { describe, expect, it } from "vitest";
import { ColumnExtractor, columnLabels } from "./extractor";

const options = { hasHeader: true, removeDuplicates: false, removeEmpty: false };

describe("columnLabels", () => {
  it("uses header names, without a BOM, and numbers empty ones", () => {
    expect(columnLabels(["\uFEFFid", " name ", ""], true)).toEqual(["id", "name", "Column 3"]);
  });

  it("shows a sample value when there is no header", () => {
    expect(columnLabels(["Ana", "", "a".repeat(30)], false)).toEqual([
      "Column 1 (Ana)",
      "Column 2",
      `Column 3 (${"a".repeat(23)}…)`,
    ]);
  });
});

describe("ColumnExtractor", () => {
  it("keeps the chosen columns in the chosen order, header included", () => {
    const extractor = new ColumnExtractor({ ...options, columns: [2, 0] });
    expect(
      extractor.push([
        ["\uFEFFid", "name", "phone"],
        ["1", "Ana", "555-0101"],
      ]),
    ).toEqual([
      ["phone", "id"],
      ["555-0101", "1"],
    ]);
    expect(extractor.push([["2", "Ben", "555-0102"]])).toEqual([["555-0102", "2"]]);
    expect(extractor.stats).toMatchObject({ rowsRead: 2, rowsWritten: 2 });
  });

  it("strips the BOM from the first header cell", () => {
    const extractor = new ColumnExtractor({ ...options, columns: [0] });
    expect(extractor.push([["\uFEFFid"], ["1"]])).toEqual([["id"], ["1"]]);
  });

  it("fills missing cells of short rows with empty values", () => {
    const extractor = new ColumnExtractor({ ...options, hasHeader: false, columns: [0, 3] });
    expect(extractor.push([["a", "b"]])).toEqual([["a", ""]]);
  });

  it("removes duplicate and empty rows across chunks", () => {
    const extractor = new ColumnExtractor({
      ...options,
      columns: [1],
      removeDuplicates: true,
      removeEmpty: true,
    });
    extractor.push([
      ["id", "email"],
      ["1", "a@x.com"],
      ["2", " "],
    ]);
    expect(
      extractor.push([
        ["3", "a@x.com"],
        ["4", "b@x.com"],
      ]),
    ).toEqual([["b@x.com"]]);
    expect(extractor.stats).toEqual({
      rowsRead: 4,
      rowsWritten: 2,
      duplicatesRemoved: 1,
      emptyRemoved: 1,
    });
  });

  it("does not treat the first row as a header when there is none", () => {
    const extractor = new ColumnExtractor({ ...options, hasHeader: false, columns: [0] });
    expect(extractor.push([["x"], ["x"]])).toEqual([["x"], ["x"]]);
  });

  it("refuses an empty selection", () => {
    expect(() => new ColumnExtractor({ ...options, columns: [] })).toThrow(/at least one/);
  });
});
