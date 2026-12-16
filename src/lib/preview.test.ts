import { describe, expect, it } from "vitest";
import { previewCsv, previewJson, previewSheet, previewXml, roundEstimate } from "./preview";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("previewCsv", () => {
  it("shows every row of a small file with what was detected", () => {
    const text = "\uFEFFid;name\r\n1;Zoé\r\n2;Ben\r\n";
    const preview = previewCsv(bytes(text), bytes(text).byteLength);
    expect(preview.rows).toEqual([
      ["id", "name"],
      ["1", "Zoé"],
      ["2", "Ben"],
    ]);
    expect(preview.total).toEqual({ count: 3, exact: true });
    expect(preview.facts).toEqual([
      "Delimiter: semicolon (;)",
      "Encoding: UTF-8 with BOM",
      "Line endings: Windows (CRLF)",
      "Columns: 2",
    ]);
    expect(preview.warnings).toEqual([]);
  });

  it("estimates the row count of a large file from its start and drops the partial line", () => {
    const sample = bytes("a,b\n1,2\n3,4\n5,6");
    const preview = previewCsv(sample, 1_000_000);
    expect(preview.rows).toEqual([
      ["a", "b"],
      ["1", "2"],
      ["3", "4"],
    ]);
    expect(preview.total?.exact).toBe(false);
    expect(preview.total?.count).toBe(roundEstimate((3 * 1_000_000) / 11));
  });

  it("does not fail on a multi-byte character cut at the end of the sample", () => {
    const full = bytes("name\nZoé\nZoé\n");
    const preview = previewCsv(full.slice(0, full.byteLength - 2), full.byteLength);
    expect(preview.warnings).toEqual([]);
    expect(preview.rows).toEqual([["name"], ["Zoé"]]);
  });

  it("reads text that is not UTF-8 as Windows-1252 and says so", () => {
    const latin1 = new Uint8Array([0x6e, 0x0a, 0x43, 0x61, 0x66, 0xe9, 0x0a]);
    const preview = previewCsv(latin1, latin1.byteLength);
    expect(preview.facts).toContain("Encoding: Windows-1252");
    expect(preview.warnings[0]).toMatch(/not UTF-8/);
    expect(preview.rows[1]).toEqual(["Caf\u00E9"]);
  });

  it("warns when rows have a different number of fields", () => {
    const text = "a,b\n1,2,3\n";
    expect(previewCsv(bytes(text), bytes(text).byteLength).warnings[0]).toMatch(
      /different number of fields/,
    );
  });

  it("clips very long cells", () => {
    const text = `a\n${"x".repeat(500)}\n`;
    const cell = previewCsv(bytes(text), bytes(text).byteLength).rows[1]![0]!;
    expect(cell).toHaveLength(201);
    expect(cell.endsWith("…")).toBe(true);
  });
});

describe("roundEstimate", () => {
  it("keeps two significant digits", () => {
    expect(roundEstimate(87)).toBe(87);
    expect(roundEstimate(272_727)).toBe(270_000);
    expect(roundEstimate(1_049_999)).toBe(1_000_000);
  });
});

describe("previewSheet", () => {
  it("pads rows to the same width and names the sheet", () => {
    const preview = previewSheet([["a", "b"], ["1"]], 2, "Orders", 3);
    expect(preview.rows).toEqual([
      ["a", "b"],
      ["1", ""],
    ]);
    expect(preview.facts[0]).toBe("Sheet: Orders (1 of 3 shown)");
  });
});

describe("previewJson", () => {
  it("shows records as columns", () => {
    const preview = previewJson(
      {
        columns: ["id", "ok"],
        rows: [
          [1, true],
          [2, null],
        ],
      },
      "data",
    );
    expect(preview.rows).toEqual([
      ["1", "true"],
      ["2", ""],
    ]);
    expect(preview.facts[0]).toBe('Records: in the "data" array');
  });
});

describe("previewXml", () => {
  const xml =
    '<orders><order id="1"><customer>Ana</customer></order><order id="2"><total>9</total></order></orders>';
  const options = {
    recordTag: "",
    encoding: "utf-8",
    fileSize: xml.length,
    sampleBytes: xml.length,
  };

  it("detects the row element and counts records", () => {
    const preview = previewXml(xml, options);
    expect(preview.columns).toEqual(["@id", "customer", "total"]);
    expect(preview.rows).toEqual([
      ["1", "Ana", ""],
      ["2", "", "9"],
    ]);
    expect(preview.total).toEqual({ count: 2, exact: true });
    expect(preview.facts[0]).toBe("Row element: <orders/order>");
  });

  it("reads records from a sample cut mid-document without a count", () => {
    const cut = xml.slice(0, xml.indexOf("<total>"));
    const preview = previewXml(cut, { ...options, sampleBytes: cut.length });
    expect(preview.rows).toHaveLength(1);
    expect(preview.total).toBeNull();
  });

  it("uses the row element typed by the user", () => {
    const preview = previewXml(xml, { ...options, recordTag: "customer" });
    expect(preview.columns).toEqual(["#text"]);
  });

  it("explains a missing row element", () => {
    expect(() => previewXml(xml, { ...options, recordTag: "item" })).toThrow(
      "No <item> elements were found.",
    );
  });
});
