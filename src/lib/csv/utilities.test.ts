import { gunzipSync, strToU8, unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { archiveName, compressFiles, minifyCsv } from "./compress";
import { defaultFormatOptions, formatCsvRows, CsvFormatter, toAscii } from "./formatter";
import { DEFAULT_FIELDS, FIELD_TYPES, RowGenerator } from "./generator";
import { kmzToKml } from "@/lib/geo/kmz";
import { zipSync } from "fflate";

describe("CSV formatter", () => {
  const rows = [
    ["name", "amount", "note"],
    ["Ana", "12.5", 'Says "hi"'],
    ["", "", ""],
    ["José", "-3", "a,b"],
  ];

  it("quotes every field by default and drops empty rows", () => {
    expect(formatCsvRows(rows, defaultFormatOptions)).toBe(
      '"name","amount","note"\r\n"Ana","12.5","Says ""hi"""\r\n"José","-3","a,b"\r\n',
    );
  });

  it("supports minimal, non-numeric and no quoting, other delimiters and line endings", () => {
    const base = { ...defaultFormatOptions, lineEnding: "\n" as const };
    expect(formatCsvRows(rows, { ...base, quote: "minimal" })).toBe(
      'name,amount,note\nAna,12.5,"Says ""hi"""\nJosé,-3,"a,b"\n',
    );
    expect(formatCsvRows(rows, { ...base, quote: "nonNumeric", delimiter: ";" })).toBe(
      '"name";"amount";"note"\n"Ana";12.5;"Says ""hi"""\n"José";-3;"a,b"\n',
    );
    expect(formatCsvRows([["a", "b,c"]], { ...base, quote: "none", delimiter: "\t" })).toBe(
      "a\tb,c\n",
    );
    expect(formatCsvRows([["it's"]], { ...base, quoteChar: "'" })).toBe("'it''s'\n");
  });

  it("transliterates to ASCII and counts changes", () => {
    expect(toAscii("Crème brûlée – “Zoë” ß Łódź 50 € 北京")).toEqual({
      text: 'Creme brulee - "Zoe" ss Lodz 50 EUR ',
      changed: 14,
    });
    const formatter = new CsvFormatter({
      ...defaultFormatOptions,
      quote: "minimal",
      ascii: "transliterate",
      trim: true,
    });
    expect(
      formatter.push([
        [" Müller ", "x"],
        [" ", ""],
      ]),
    ).toBe("Muller,x\r\n");
    expect(formatter.stats).toEqual({ rows: 1, removedRows: 1, asciiChanges: 1 });
  });
});

describe("CSV generator", () => {
  it("is deterministic for a seed and fills each column", () => {
    const a = new RowGenerator(DEFAULT_FIELDS, 42);
    const b = new RowGenerator(DEFAULT_FIELDS, 42);
    const rowA = a.next();
    expect(rowA).toEqual(b.next());
    expect(rowA[0]).toBe("1");
    expect(rowA[2]).toMatch(/^[a-z]+\.[a-z]+\d+@example\.com$/);
    expect(rowA[2]!.startsWith(rowA[1]!.split(" ")[0]!.toLowerCase())).toBe(true);
    expect(rowA[4]).toMatch(/^20(2[0-6])-\d\d-\d\d$/);
    expect(rowA[5]).toMatch(/^\d+\.\d\d$/);
    expect(a.next()[0]).toBe("2");
  });

  it("produces a value for every field type", () => {
    const fields = FIELD_TYPES.map(({ type }) => ({
      name: type,
      type,
      value: type === "list" ? "x, y" : "EUR",
    }));
    const row = new RowGenerator(fields, 7).next();
    fields.forEach((field, i) => {
      if (field.type === "empty") expect(row[i]).toBe("");
      else expect(row[i], field.type).not.toBe("");
    });
    expect(row[fields.findIndex((f) => f.type === "uuid")]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(["x", "y"]).toContain(row[fields.findIndex((f) => f.type === "list")]);
  });
});

describe("CSV compressor", () => {
  it("minifies without changing values", () => {
    expect(minifyCsv('﻿"name";"note"\r\n"Ana";"a;b"\r\n\r\n"Ben";""\r\n')).toBe(
      'name;note\nAna;"a;b"\nBen;\n',
    );
  });

  it("writes ZIP and GZIP archives that decompress to the input", () => {
    const csv = "a,b\n" + "1,2\n".repeat(1000);
    const files = [
      { name: "data.csv", bytes: strToU8(csv) },
      { name: "data.csv", bytes: strToU8("x\n") },
    ];
    const zip = unzipSync(compressFiles(files, "zip"));
    expect(Object.keys(zip)).toEqual(["data.csv", "data (2).csv"]);
    expect(strFromU8(zip["data.csv"]!)).toBe(csv);
    const gz = compressFiles([files[0]!], "gzip");
    expect(gz.length).toBeLessThan(csv.length / 10);
    expect(strFromU8(gunzipSync(gz))).toBe(csv);
    expect(() => compressFiles(files, "gzip")).toThrow(/single file/);
    expect(archiveName([files[0]!], "gzip")).toBe("data.csv.gz");
    expect(archiveName([files[0]!], "zip")).toBe("data.zip");
    expect(archiveName(files, "zip")).toBe("csv-files.zip");
  });
});

describe("KMZ", () => {
  it("reads doc.kml first, else the first KML", () => {
    const kmz = zipSync({
      "files/other.kml": strToU8("<kml>other</kml>"),
      "doc.kml": strToU8("<kml>é</kml>"),
      "files/icon.png": new Uint8Array([1, 2]),
    });
    expect(kmzToKml(kmz)).toEqual({ kml: "<kml>é</kml>", name: "doc.kml" });
    expect(kmzToKml(zipSync({ "b/x.kml": strToU8("1"), "a.kml": strToU8("2") })).name).toBe(
      "a.kml",
    );
    expect(() => kmzToKml(zipSync({ "x.png": new Uint8Array([1]) }))).toThrow(/No KML/);
    expect(() => kmzToKml(strToU8("not a zip"))).toThrow(/not a valid KMZ/);
  });
});
