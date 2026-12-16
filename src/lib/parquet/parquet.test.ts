import { describe, expect, it } from "vitest";
import { parquetWriteBuffer } from "hyparquet-writer";
import Papa from "papaparse";
import { getTool } from "@/lib/tools/registry";
import {
  cellText,
  inferType,
  parquetInfo,
  readParquetRows,
  rowsToParquet,
  uniqueNames,
} from "./parquet";

describe("Parquet to rows", () => {
  it("reads typed columns as text", async () => {
    const buffer = parquetWriteBuffer({
      columnData: [
        { name: "id", data: [1, 2, null], type: "INT32" },
        { name: "big", data: [1n, 9007199254740993n, null], type: "INT64" },
        { name: "name", data: ["Ana", "Café", null], type: "STRING" },
        { name: "ok", data: [true, false, null], type: "BOOLEAN" },
        { name: "price", data: [1.5, 2, null], type: "DOUBLE" },
        {
          name: "ts",
          data: [new Date(Date.UTC(2026, 10, 3, 9, 30)), new Date(Date.UTC(2026, 10, 4)), null],
          type: "TIMESTAMP",
        },
      ],
    });
    expect(parquetInfo(buffer)).toEqual({
      columns: ["id", "big", "name", "ok", "price", "ts"],
      rows: 3,
      rowGroups: 1,
      codec: "SNAPPY",
    });
    expect(await readParquetRows(buffer, 0, 3)).toEqual([
      ["1", "1", "Ana", "true", "1.5", "2026-11-03T09:30:00Z"],
      ["2", "9007199254740993", "Café", "false", "2", "2026-11-04"],
      ["", "", "", "", "", ""],
    ]);
    expect(await readParquetRows(buffer, 1, 2)).toHaveLength(1);
  });

  it("writes nested and binary values as JSON and base64", () => {
    expect(cellText({ a: [1n, new Date(Date.UTC(2026, 0, 2))] })).toBe('{"a":["1","2026-01-02"]}');
    expect(cellText(new Uint8Array([104, 105]))).toBe("aGk=");
  });

  it("rejects files that are not Parquet", () => {
    expect(() => parquetInfo(new TextEncoder().encode("id,name\n1,Ana").buffer)).toThrow(
      /not a Parquet file/,
    );
  });
});

describe("rows to Parquet", () => {
  it("infers types and keeps codes with leading zeros as text", () => {
    expect(inferType(["1", "-20", ""])).toBe("INT32");
    expect(inferType(["1", "3000000000"])).toBe("INT64");
    expect(inferType(["1.5", "2", "1e3"])).toBe("DOUBLE");
    expect(inferType(["02134", "10001"])).toBe("STRING");
    expect(inferType(["TRUE", "false"])).toBe("BOOLEAN");
    expect(inferType(["2026-11-03", "2026-11-04 09:30"])).toBe("TIMESTAMP");
    expect(inferType(["11/03/2026"])).toBe("STRING");
    expect(inferType(["", ""])).toBe("STRING");
  });

  it("makes column names unique", () => {
    expect(uniqueNames(["﻿id", "name", "Name", ""])).toEqual(["id", "name", "Name_2", "column_4"]);
  });

  it("writes a Parquet file that reads back to the same values", async () => {
    const result = rowsToParquet(
      ["id", "zip", "name", "total", "active", "joined", "big"],
      [
        ["1", "02134", "Ana García", "312.5", "true", "2024-01-15", "9007199254740993"],
        ["2", "10001", "", "49.9", "false", "", "3000000000"],
      ],
      { inferTypes: true, compression: "SNAPPY" },
    );
    expect(result.columns.map((c) => c.type)).toEqual([
      "INT32",
      "STRING",
      "STRING",
      "DOUBLE",
      "BOOLEAN",
      "TIMESTAMP",
      "INT64",
    ]);
    expect(parquetInfo(result.buffer).rows).toBe(2);
    expect(await readParquetRows(result.buffer, 0, 2)).toEqual([
      ["1", "02134", "Ana García", "312.5", "true", "2024-01-15", "9007199254740993"],
      ["2", "10001", "", "49.9", "false", "", "3000000000"],
    ]);
  });

  it("can keep every column as text, uncompressed", async () => {
    const result = rowsToParquet(["a"], [["1"]], {
      inferTypes: false,
      compression: "UNCOMPRESSED",
    });
    expect(result.columns[0]!.type).toBe("STRING");
    expect(parquetInfo(result.buffer).codec).toBe("UNCOMPRESSED");
  });
});

describe("Parquet tool examples", () => {
  it("parquet-to-csv: the schema and rows shown round-trip", async () => {
    const { input, output } = getTool("parquet-to-csv")!.example;
    const [header, ...body] = Papa.parse<string[]>(output.code).data;
    const result = rowsToParquet(header!, body, { inferTypes: true, compression: "SNAPPY" });
    const schema = result.columns.map((c) => `${c.name} ${c.type}`).join(", ");
    expect(input.code).toContain(`Schema: ${schema}`);
    expect(
      Papa.unparse([header!, ...(await readParquetRows(result.buffer, 0, 2))]).replace(
        /\r\n/g,
        "\n",
      ),
    ).toBe(output.code);
  });

  it("csv-to-parquet: the column types shown are the ones detected", () => {
    const { input, output } = getTool("csv-to-parquet")!.example;
    const [header, ...body] = Papa.parse<string[]>(input.code).data;
    const result = rowsToParquet(header!, body, { inferTypes: true, compression: "SNAPPY" });
    expect(result.columns.map((c) => `${c.name}: ${c.type}`).join("\n")).toBe(output.code);
  });
});
