import { describe, expect, it } from "vitest";
import {
  columnToList,
  detectSeparator,
  listToColumn,
  splitLines,
  type ColumnOptions,
  type ListOptions,
} from "./list";

const base: ListOptions = {
  separator: ", ",
  quote: "none",
  wrap: "none",
  perLine: 0,
  trim: true,
  skipEmpty: true,
  unique: false,
  ignoreCase: false,
  sort: "none",
};

const column: ColumnOptions = {
  separator: "auto",
  unquote: true,
  trim: true,
  skipEmpty: true,
  unique: false,
  ignoreCase: false,
  sort: "none",
};

describe("columnToList", () => {
  it("joins a pasted Excel column", () => {
    expect(columnToList("apple\nbanana\r\ncherry\n", base)).toEqual({
      text: "apple, banana, cherry",
      read: 3,
      written: 3,
      duplicates: 0,
    });
  });

  it("quotes for SQL IN clauses and JSON arrays", () => {
    expect(
      columnToList("1001\n O'Brien \n\n1003", { ...base, quote: "single", wrap: "parentheses" })
        .text,
    ).toBe("('1001', 'O''Brien', '1003')");
    expect(
      columnToList('a\nsay "hi"', { ...base, separator: ",", quote: "double", wrap: "brackets" })
        .text,
    ).toBe('["a","say \\"hi\\""]');
  });

  it("removes duplicates, ignoring case if asked, and sorts naturally", () => {
    const result = columnToList("b10\nB2\nb2\na1\nb10", {
      ...base,
      unique: true,
      ignoreCase: true,
      sort: "asc",
    });
    expect(result.text).toBe("a1, B2, b10");
    expect(result.duplicates).toBe(2);
    expect(columnToList("1\n3\n2", { ...base, sort: "desc" }).text).toBe("3, 2, 1");
  });

  it("can keep empty values and spaces, and break lines every N values", () => {
    expect(
      columnToList(" a \n\nb", { ...base, trim: false, skipEmpty: false, separator: "|" }).text,
    ).toBe(" a ||b");
    expect(columnToList("1\n2\n3\n4\n5", { ...base, perLine: 2 }).text).toBe("1, 2,\n3, 4,\n5");
  });

  it("returns nothing for empty input", () => {
    expect(splitLines("")).toEqual([]);
    expect(columnToList("", { ...base, wrap: "parentheses" }).text).toBe("");
  });
});

describe("listToColumn", () => {
  it("detects the separator", () => {
    expect(detectSeparator("a, b, c")).toBe(",");
    expect(detectSeparator("a;b;c")).toBe(";");
    expect(detectSeparator("a\tb")).toBe("\t");
    expect(detectSeparator("'x, y'|z|w")).toBe("|");
    expect(detectSeparator("one two three")).toBe(" ");
    expect(detectSeparator("O'Brien, Smith, D'Souza")).toBe(",");
    expect(listToColumn("O'Brien, Smith, D'Souza", column).text).toBe("O'Brien\nSmith\nD'Souza");
  });

  it("splits a list into one value per line, removing quotes and brackets", () => {
    expect(listToColumn("('1001', 'O''Brien', '1003')", column)).toMatchObject({
      text: "1001\nO'Brien\n1003",
      separator: ",",
      written: 3,
    });
    expect(listToColumn('["a", "b, c", "d"]', column).text).toBe("a\nb, c\nd");
    expect(listToColumn("a,\nb,\nc", column).text).toBe("a\nb\nc");
  });

  it("can keep quotes and use a chosen separator", () => {
    expect(listToColumn('"a";"b"', { ...column, unquote: false, separator: ";" }).text).toBe(
      '"a"\n"b"',
    );
    expect(listToColumn("x y  z", { ...column, separator: " " }).text).toBe("x\ny\nz");
  });

  it("dedupes and sorts", () => {
    expect(listToColumn("c, a, b, a", { ...column, unique: true, sort: "asc" })).toMatchObject({
      text: "a\nb\nc",
      duplicates: 1,
    });
  });
});
