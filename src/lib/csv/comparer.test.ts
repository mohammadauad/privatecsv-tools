import { describe, expect, it } from "vitest";
import { alignRow, compareRows, diffRows, suggestKeyColumn, unionHeader } from "./comparer";

describe("unionHeader / alignRow", () => {
  it("keeps A order and appends columns only in B", () => {
    expect(unionHeader(["id", "name"], ["name", "email", "id"])).toEqual(["id", "name", "email"]);
  });

  it("aligns a B row onto the union header", () => {
    const header = unionHeader(["id", "name"], ["email", "id"]);
    expect(alignRow(["a@x.com", "1"], ["email", "id"], header)).toEqual(["1", "", "a@x.com"]);
  });
});

describe("compareRows", () => {
  it("finds rows only in A, only in B, and in both (whole-row)", () => {
    const result = compareRows(
      [
        ["id", "name"],
        ["1", "Ana"],
        ["2", "Ben"],
      ],
      [
        ["id", "name"],
        ["1", "Ana"],
        ["3", "Cara"],
      ],
      { hasHeader: true, keyColumns: [], skipEmpty: true },
    );
    expect(result.stats).toMatchObject({
      rowsA: 2,
      rowsB: 2,
      onlyA: 1,
      onlyB: 1,
      both: 1,
      changed: 0,
    });
    expect(result.onlyA).toEqual([["2", "Ben"]]);
    expect(result.onlyB).toEqual([["3", "Cara"]]);
  });

  it("detects changed rows when matching on a key column", () => {
    const result = compareRows(
      [
        ["id", "city"],
        ["1", "Lisbon"],
        ["2", "Leeds"],
      ],
      [
        ["id", "city"],
        ["1", "Porto"],
        ["2", "Leeds"],
      ],
      { hasHeader: true, keyColumns: [0], skipEmpty: true },
    );
    expect(result.stats.both).toBe(1);
    expect(result.stats.changed).toBe(1);
    expect(result.changedA).toEqual([["1", "Lisbon"]]);
    expect(result.changedB).toEqual([["1", "Porto"]]);
  });

  it("counts duplicate full rows as a multiset", () => {
    const result = compareRows([["a"], ["x"], ["x"]], [["a"], ["x"]], {
      hasHeader: true,
      keyColumns: [],
      skipEmpty: true,
    });
    expect(result.stats.both).toBe(1);
    expect(result.stats.onlyA).toBe(1);
    expect(result.onlyA).toEqual([["x"]]);
  });

  it("skips empty rows when asked", () => {
    const result = compareRows([["id"], ["1"], ["", ""]], [["id"], ["1"]], {
      hasHeader: true,
      keyColumns: [],
      skipEmpty: true,
    });
    expect(result.stats.rowsA).toBe(1);
    expect(result.stats.both).toBe(1);
  });

  it("throws when a key column is out of range", () => {
    expect(() =>
      compareRows([["a"], ["1"]], [["a"], ["1"]], {
        hasHeader: true,
        keyColumns: [3],
        skipEmpty: false,
      }),
    ).toThrow(/key columns/i);
  });
});

describe("diffRows / suggestKeyColumn", () => {
  const a = [
    ["id", "name", "city"],
    ["1", "Ana", "Madrid"],
    ["2", "Ben", "Lyon"],
    ["3", "Cara", "Oslo"],
  ];
  const b = [
    ["id", "name", "city"],
    ["1", "Ana", "Paris"],
    ["2", "Ben", "Lyon"],
    ["4", "Dan", "Rome"],
  ];

  it("lists changed, removed and added rows, capped per kind", () => {
    const buckets = compareRows(a, b, { hasHeader: true, keyColumns: [0], skipEmpty: true });
    expect(diffRows(buckets, 10)).toEqual([
      { kind: "changed", a: ["1", "Ana", "Madrid"], b: ["1", "Ana", "Paris"] },
      { kind: "removed", a: ["3", "Cara", "Oslo"] },
      { kind: "added", b: ["4", "Dan", "Rome"] },
    ]);
    expect(diffRows(buckets, 0)).toEqual([]);
  });

  it("suggests an id-like column only when its values are unique and filled", () => {
    expect(suggestKeyColumn(a[0]!, a.slice(1))).toBe(0);
    expect(
      suggestKeyColumn(
        ["name", "customer_id"],
        [
          ["Ana", "7"],
          ["Ben", "8"],
        ],
      ),
    ).toBe(1);
    expect(
      suggestKeyColumn(
        ["id", "name"],
        [
          ["1", "Ana"],
          ["1", "Ben"],
        ],
      ),
    ).toBeNull();
    expect(suggestKeyColumn(["name", "city"], [["Ana", "Lyon"]])).toBeNull();
    expect(suggestKeyColumn(["paid", "valid"], [["yes", "no"]])).toBeNull();
    expect(suggestKeyColumn(["orderId"], [["A1"]])).toBe(0);
  });
});
