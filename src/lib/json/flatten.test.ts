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

describe("records in common JSON shapes", () => {
  const table = (text: string) => {
    const { records, path } = extractRecords(parseJsonInput(text));
    return { path, ...recordsToTable(records) };
  };

  it("finds a list nested deeper, as APIs, GraphQL and Elasticsearch return it", () => {
    const api = '{"status":"ok","response":{"total":2,"data":[{"id":1},{"id":2}]}}';
    expect(table(api)).toEqual({ path: "response.data", columns: ["id"], rows: [[1], [2]] });
    const graphql = '{"data":{"users":[{"id":1},{"id":2}]}}';
    expect(table(graphql)).toMatchObject({ path: "data.users", rows: [[1], [2]] });
    const elastic = '{"took":3,"hits":{"total":1,"hits":[{"_id":"a","_source":{"n":1}}]}}';
    expect(table(elastic)).toMatchObject({ path: "hits.hits", columns: ["_id", "_source.n"] });
  });

  it("prefers a list of objects to an earlier list of plain values", () => {
    const json = '{"warnings":["slow"],"data":[{"id":1},{"id":2}]}';
    expect(table(json)).toMatchObject({ path: "data", rows: [[1], [2]] });
  });

  it("keeps every field of a single object that has a list of plain values", () => {
    expect(table('{"id":1,"name":"Ana","tags":["a","b"]}')).toEqual({
      path: null,
      columns: ["id", "name", "tags"],
      rows: [[1, "Ana", "a; b"]],
    });
    expect(table('{"names":["Ana","Ben"]}')).toMatchObject({
      path: "names",
      rows: [["Ana"], ["Ben"]],
    });
  });

  it("writes one row per entry of an object keyed by ID", () => {
    const json = '{"u1":{"name":"Ana","orders":[{"no":1}]},"u2":{"name":"Ben","orders":[]}}';
    expect(table(json)).toMatchObject({
      path: null,
      columns: ["key", "name", "orders"],
      rows: [
        ["u1", "Ana", '[{"no":1}]'],
        ["u2", "Ben", ""],
      ],
    });
    expect(table('{"a":{"key":1},"b":{"key":2}}').columns).toEqual(["_key", "key"]);
    // Two unrelated blocks are one record, not two rows.
    expect(table('{"user":{"id":1},"plan":{"tier":"pro"}}').rows).toEqual([[1, "pro"]]);
  });

  it("reads a list of lists as rows, with the first one as the header", () => {
    const values = '{"range":"A1:B3","values":[["id","name"],[1,"Ana"],[2,"Ben","x"]]}';
    expect(table(values)).toEqual({
      path: "values",
      columns: ["id", "name", "column 3"],
      rows: [
        [1, "Ana", null],
        [2, "Ben", "x"],
      ],
    });
    expect(table("[[1,2],[3,4]]")).toEqual({
      path: null,
      columns: ["column 1", "column 2"],
      rows: [
        [1, 2],
        [3, 4],
      ],
    });
  });

  it("keeps every digit of integers longer than 15 digits, as text", () => {
    const json =
      '[{"id":12345678901234567890,"n":123456789012345,"d":0.12345678901234567,"m":-1234567890123456}]';
    expect(table(json).rows).toEqual([
      ["12345678901234567890", 123456789012345, 0.12345678901234567, "-1234567890123456"],
    ]);
    expect(table('{"id":12345678901234567890}\n{"id":2}').rows).toEqual([
      ["12345678901234567890"],
      [2],
    ]);
  });

  it("names the broken line of a JSON Lines file", () => {
    expect(() => parseJsonInput('{"a":1}\n\n{"a":3,}\n{"a":4}')).toThrow(/line 3 column \d+/);
    expect(() => parseJsonInput('{"a":1}\n{"a":2')).toThrow(/line 2 column 7/);
  });
});
