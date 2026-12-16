import { describe, expect, it } from "vitest";
import { extractRecords, flattenRecord, parseJsonInput, recordsToTable } from "./flatten";

describe("parseJsonInput", () => {
  it("parses regular JSON, ignoring a BOM", () => {
    expect(parseJsonInput('\uFEFF[{"a":1}]')).toEqual([{ a: 1 }]);
  });

  it("falls back to JSON Lines", () => {
    expect(parseJsonInput('{"a":1}\n{"a":2}\n')).toEqual([{ a: 1 }, { a: 2 }]);
  });

  it("reports the JSON error for invalid input", () => {
    expect(() => parseJsonInput('{"a":')).toThrow(SyntaxError);
  });
});

describe("extractRecords", () => {
  it("uses a top-level array", () => {
    expect(extractRecords([1, 2])).toEqual({ records: [1, 2], path: null });
  });

  it("finds the first array property of a wrapper object", () => {
    expect(extractRecords({ total: 2, data: [{ a: 1 }, { a: 2 }] })).toEqual({
      records: [{ a: 1 }, { a: 2 }],
      path: "data",
    });
  });

  it("treats a single object as one record", () => {
    expect(extractRecords({ a: 1 }).records).toEqual([{ a: 1 }]);
  });
});

describe("flattenRecord", () => {
  it("flattens nested objects and arrays", () => {
    const flat = flattenRecord({
      id: 1,
      name: "Ada",
      active: true,
      address: { city: "London", geo: { lat: 51.5 } },
      tags: ["x", "y", null],
      orders: [{ id: 7 }],
      note: null,
      empty: {},
    });
    expect(Object.fromEntries(flat)).toEqual({
      id: 1,
      name: "Ada",
      active: true,
      "address.city": "London",
      "address.geo.lat": 51.5,
      tags: "x; y; ",
      orders: '[{"id":7}]',
      note: null,
      empty: null,
    });
  });

  it("names a bare value column 'value'", () => {
    expect(Object.fromEntries(flattenRecord(42))).toEqual({ value: 42 });
  });
});

describe("recordsToTable", () => {
  it("builds the union of columns and fills gaps with null", () => {
    expect(
      recordsToTable([
        { a: 1, b: 2 },
        { c: 3, a: 4 },
      ]),
    ).toEqual({
      columns: ["a", "b", "c"],
      rows: [
        [1, 2, null],
        [4, null, 3],
      ],
    });
  });
});
