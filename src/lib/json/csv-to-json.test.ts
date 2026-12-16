import { describe, expect, it } from "vitest";
import { CsvJsonWriter, nestingPaths, type CsvToJsonOptions } from "./csv-to-json";

const defaults: CsvToJsonOptions = {
  hasHeader: true,
  inferTypes: true,
  nest: false,
  format: "array",
  pretty: false,
};

function convert(rows: string[][], options: Partial<CsvToJsonOptions> = {}, chunk = 2) {
  const writer = new CsvJsonWriter({ ...defaults, ...options });
  let out = writer.start();
  for (let i = 0; i < rows.length; i += chunk) out += writer.push(rows.slice(i, i + chunk));
  return { text: out + writer.finish(), writer };
}

const rows = [
  ["id", "zip", "active", "address.city"],
  ["1", "02134", "true", "Boston"],
  ["2", "", "FALSE", "Lyon"],
];

describe("CsvJsonWriter", () => {
  it("writes an array of objects with safe type inference", () => {
    const { text, writer } = convert(rows);
    expect(JSON.parse(text)).toEqual([
      { id: 1, zip: "02134", active: true, "address.city": "Boston" },
      { id: 2, zip: "", active: false, "address.city": "Lyon" },
    ]);
    expect(writer.rowCount).toBe(2);
  });

  it("keeps every value as text when inference is off", () => {
    const { text } = convert(rows, { inferTypes: false });
    expect(JSON.parse(text)[0]).toEqual({
      id: "1",
      zip: "02134",
      active: "true",
      "address.city": "Boston",
    });
  });

  it("nests dotted columns", () => {
    const { text } = convert(rows, { nest: true });
    expect(JSON.parse(text)[0]).toEqual({
      id: 1,
      zip: "02134",
      active: true,
      address: { city: "Boston" },
    });
  });

  it("writes JSON Lines", () => {
    const { text } = convert([["a"], ["1"], ["2"]], { format: "lines" });
    expect(text).toBe('{"a":1}\n{"a":2}\n');
  });

  it("pretty-prints an indented array and is independent of chunking", () => {
    const a = convert(rows, { pretty: true }, 1).text;
    const b = convert(rows, { pretty: true }, 100).text;
    expect(a).toBe(b);
    expect(a.startsWith('[\n  {\n    "id": 1,')).toBe(true);
    expect(a.endsWith("}\n]\n")).toBe(true);
  });

  it("writes arrays when there is no header", () => {
    const { text } = convert(
      [
        ["1", "x"],
        ["2", "y"],
      ],
      { hasHeader: false },
    );
    expect(JSON.parse(text)).toEqual([
      [1, "x"],
      [2, "y"],
    ]);
  });

  it("names empty and duplicate headers and keeps cells beyond the header", () => {
    const { text, writer } = convert([
      ["id", "", "id"],
      ["1", "2", "3", "4"],
    ]);
    expect(JSON.parse(text)).toEqual([{ id: 1, column2: 2, id_2: 3, column4: 4 }]);
    expect(writer.columns).toEqual(["id", "column2", "id_2", "column4"]);
  });

  it("produces a valid empty array for a header-only file", () => {
    expect(JSON.parse(convert([["a"]]).text)).toEqual([]);
    expect(JSON.parse(convert([["a"]], { pretty: true }).text)).toEqual([]);
  });

  it("does not let a __proto__ column change the object prototype", () => {
    const { text } = convert(
      [
        ["__proto__.polluted", "a"],
        ["yes", "1"],
      ],
      { nest: true },
    );
    const parsed = JSON.parse(text) as Record<string, unknown>[];
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(parsed[0]!)).toEqual(["__proto__", "a"]);
  });
});

describe("nestingPaths", () => {
  it("keeps keys flat when nesting would overwrite another value", () => {
    expect(nestingPaths(["a", "a.b", "c.d", "e..f", "g."])).toEqual([
      ["a"],
      ["a.b"],
      ["c", "d"],
      ["e..f"],
      ["g."],
    ]);
  });
});
