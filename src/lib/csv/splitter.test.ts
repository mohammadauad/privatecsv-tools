import { describe, expect, it } from "vitest";
import { CsvSplitter, type SplitPart, utf8Length } from "./splitter";

function split(rows: string[][], rowsPerFile: number, repeatHeader: boolean, chunkSize = 2) {
  const parts: SplitPart[] = [];
  const splitter = new CsvSplitter({ rowsPerFile, repeatHeader }, (part) => parts.push(part));
  for (let i = 0; i < rows.length; i += chunkSize) {
    splitter.push(rows.slice(i, i + chunkSize));
  }
  const total = splitter.finish();
  return { parts, total };
}

const data = [
  ["id", "name"],
  ["1", "Ada"],
  ["2", "Grace"],
  ["3", "Linus"],
  ["4", "Margaret"],
  ["5", "Alan"],
];

describe("CsvSplitter", () => {
  it("repeats the header in every part and keeps a short final part", () => {
    const { parts, total } = split(data, 2, true);

    expect(total).toBe(3);
    expect(parts.map((p) => p.rowCount)).toEqual([2, 2, 1]);
    expect(parts[0]?.csv).toBe("id,name\r\n1,Ada\r\n2,Grace");
    expect(parts[2]?.csv).toBe("id,name\r\n5,Alan");
  });

  it("treats every row as data when there is no header", () => {
    const { parts } = split(data, 3, false);

    expect(parts.map((p) => p.rowCount)).toEqual([3, 3]);
    expect(parts[0]?.csv.startsWith("id,name")).toBe(true);
  });

  it("is independent of how input rows are chunked", () => {
    const a = split(data, 2, true, 1).parts.map((p) => p.csv);
    const b = split(data, 2, true, 100).parts.map((p) => p.csv);
    expect(a).toEqual(b);
  });

  it("re-quotes fields containing delimiters, quotes and newlines", () => {
    const { parts } = split([["note"], ['a "quoted", value'], ["multi\nline"]], 10, true);
    expect(parts[0]?.csv).toBe('note\r\n"a ""quoted"", value"\r\n"multi\nline"');
  });

  it("writes parts with the requested delimiter", () => {
    const parts: SplitPart[] = [];
    const splitter = new CsvSplitter({ rowsPerFile: 5, repeatHeader: true, delimiter: ";" }, (p) =>
      parts.push(p),
    );
    splitter.push([
      ["id", "note"],
      ["1", "a;b"],
    ]);
    splitter.finish();
    expect(parts[0]?.csv).toBe('id;note\r\n1;"a;b"');
  });

  it("emits nothing for a header-only file", () => {
    const { parts, total } = split([["id", "name"]], 2, true);
    expect(total).toBe(0);
    expect(parts).toEqual([]);
  });

  it("rejects invalid limits", () => {
    for (const options of [
      { rowsPerFile: 0 },
      { rowsPerFile: 1.5 },
      { maxBytes: 0 },
      { maxBytes: 10.5 },
      {},
    ]) {
      expect(() => new CsvSplitter({ ...options, repeatHeader: true }, () => {})).toThrow(
        RangeError,
      );
    }
  });
});

describe("CsvSplitter by size", () => {
  const bytes = (text: string) => new TextEncoder().encode(text).length;

  function splitBySize(rows: string[][], maxBytes: number, bom = false) {
    const parts: SplitPart[] = [];
    const splitter = new CsvSplitter({ maxBytes, repeatHeader: true, bom }, (p) => parts.push(p));
    splitter.push(rows);
    splitter.finish();
    return parts;
  }

  it("fills each part as close to the limit as possible without exceeding it", () => {
    // "id,name" (7) + CRLF + "1,Ada" (5) + CRLF + "2,Grace" (7) = 23 bytes.
    const parts = splitBySize(data, 23);
    expect(parts[0]?.csv).toBe("id,name\r\n1,Ada\r\n2,Grace");
    for (const part of parts) expect(bytes(part.csv)).toBeLessThanOrEqual(23);
    expect(parts.reduce((sum, p) => sum + p.rowCount, 0)).toBe(5);
  });

  it("counts multi-byte characters and the BOM in the size", () => {
    const rows = [["name"], ["é"], ["é"], ["é"]];
    // BOM (3) + "name" (4) + CRLF + "é" (2) + CRLF + "é" (2) = 15 bytes.
    const parts = splitBySize(rows, 15, true);
    expect(parts.map((p) => p.rowCount)).toEqual([2, 1]);
    expect(bytes(parts[0]!.csv)).toBe(15);
    expect(parts.every((p) => p.csv.startsWith("\uFEFFname\r\n"))).toBe(true);
  });

  it("gives a row larger than the limit a part of its own", () => {
    const parts = splitBySize([["h"], ["x".repeat(50)], ["y"]], 10);
    expect(parts.map((p) => p.rowCount)).toEqual([1, 1]);
  });

  it("applies the row limit and the size limit together", () => {
    const parts: SplitPart[] = [];
    const splitter = new CsvSplitter({ rowsPerFile: 2, maxBytes: 1000, repeatHeader: true }, (p) =>
      parts.push(p),
    );
    splitter.push(data);
    splitter.finish();
    expect(parts.map((p) => p.rowCount)).toEqual([2, 2, 1]);
  });
});

describe("utf8Length", () => {
  it("matches TextEncoder for ASCII, accents, CJK and emoji", () => {
    for (const text of ["abc", "Chloé", "東京", "a😀b", ""]) {
      expect(utf8Length(text)).toBe(new TextEncoder().encode(text).length);
    }
  });
});
