import { describe, expect, it } from "vitest";
import { compareCells, CsvTable, type ViewQuery } from "./viewer";

const all: ViewQuery = { hasHeader: true, search: "", searchColumn: null, sort: null };

function table(): CsvTable {
  const t = new CsvTable();
  t.add([
    ["name", "city", "amount"],
    ["Ana", "Madrid", "120"],
    ["liam", "Boston", "9.5"],
    ["Zoë", "Lyon", ""],
    ["Kenji", "Osaka", "1,250.00"],
    ["Ben", "madrid", "35", "extra"],
  ]);
  return t;
}

describe("compareCells", () => {
  it("sorts numbers by value and text naturally", () => {
    expect(compareCells("9", "10")).toBeLessThan(0);
    expect(compareCells("1,250.00", "35")).toBeGreaterThan(0);
    expect(compareCells("3,5", "3,14")).toBeGreaterThan(0);
    expect(compareCells("file2", "file10")).toBeLessThan(0);
    expect(compareCells("apple", "Banana")).toBeLessThan(0);
  });

  it("puts empty cells last", () => {
    expect(compareCells("", "a")).toBeGreaterThan(0);
    expect(compareCells("a", " ")).toBeLessThan(0);
  });
});

describe("CsvTable", () => {
  it("pages every data row with the widest row's column count", () => {
    const page = table().page(all, 0, 2);
    expect(page.columns).toEqual(["name", "city", "amount", "Column 4"]);
    expect(page.total).toBe(5);
    expect(page.matched).toBe(5);
    expect(page.rows).toEqual([
      { number: 2, cells: ["Ana", "Madrid", "120", ""] },
      { number: 3, cells: ["liam", "Boston", "9.5", ""] },
    ]);
  });

  it("treats the first row as data without a header", () => {
    const page = table().page({ ...all, hasHeader: false }, 0, 1);
    expect(page.columns[0]).toBe("Column 1");
    expect(page.total).toBe(6);
    expect(page.rows[0]).toEqual({ number: 1, cells: ["name", "city", "amount", ""] });
  });

  it("searches case-insensitively in every column or in one", () => {
    const t = table();
    expect(t.page({ ...all, search: "MADRID" }, 0, 10).rows.map((r) => r.number)).toEqual([2, 6]);
    expect(t.page({ ...all, search: "a", searchColumn: 0 }, 0, 10).matched).toBe(2);
    expect(t.page({ ...all, search: "name" }, 0, 10).matched).toBe(0); // header is not searched
  });

  it("sorts by a column in both directions with empty cells last", () => {
    const t = table();
    const names = (direction: "asc" | "desc") =>
      t.page({ ...all, sort: { column: 2, direction } }, 0, 10).rows.map((row) => row.cells[0]);
    expect(names("asc")).toEqual(["liam", "Ben", "Ana", "Kenji", "Zoë"]);
    expect(names("desc")).toEqual(["Kenji", "Ana", "Ben", "liam", "Zoë"]);
  });

  it("exports the matching rows in display order under the header", () => {
    const rows = table().exportRows({
      ...all,
      search: "madrid",
      sort: { column: 0, direction: "asc" },
    });
    expect(rows.map((row) => row[0])).toEqual(["name", "Ana", "Ben"]);
  });

  it("exports only the chosen columns, in the given order", () => {
    const full = table().exportRows(all);
    const picked = table().exportRows(all, [1, 0]);
    expect(picked).toEqual(full.map((row) => [row[1] ?? "", row[0] ?? ""]));
  });
});
