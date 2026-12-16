import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  describeLayout,
  detectFixedWidth,
  detectLayout,
  isRuleLine,
  parseText,
  rectangle,
  rowsToText,
} from "./txt";

const trim = { trim: true };

describe("detectLayout", () => {
  it("finds the delimiter used on every line", () => {
    expect(detectLayout("id\tname\n1\tAna\n2\tLiam")).toEqual({
      kind: "delimited",
      delimiter: "\t",
    });
    expect(detectLayout("id|name|city\n1|Ana|Madrid\n2|Liam|Dublin")).toEqual({
      kind: "delimited",
      delimiter: "|",
    });
    expect(detectLayout("id;name\n1;Ana\n2;Liam")).toEqual({ kind: "delimited", delimiter: ";" });
    // Commas inside quotes do not count.
    expect(detectLayout('a;b\n"x, y";1\n"z, w";2')).toEqual({ kind: "delimited", delimiter: ";" });
  });

  it("recognizes fixed-width reports, space-aligned columns and plain lists", () => {
    const report = [
      "Name        Age  City",
      "----------  ---  ---------",
      "Ana García   34  Madrid",
      "Liam O'Neil  28  Dublin",
      "Kenji Sato       Tokyo",
    ].join("\n");
    // An empty cell (Kenji's age) is why fixed width wins over splitting on spaces.
    expect(detectLayout(report)).toEqual({ kind: "fixed", starts: [0, 12, 17], skip: 0 });
    expect(parseText(report, detectLayout(report), trim).at(-1)).toEqual([
      "Kenji Sato",
      "",
      "Tokyo",
    ]);
    expect(detectLayout("Ana  34  Madrid\nLiam  28  New York")).toEqual({ kind: "spaces" });
    expect(detectLayout("apple\nbanana split\ncherry")).toEqual({ kind: "lines" });
    expect(describeLayout({ kind: "fixed", starts: [0, 5], skip: 0 })).toBe(
      "fixed-width, 2 columns",
    );
  });

  it("skips a report title above fixed-width columns", () => {
    const report = [
      "INVENTORY REPORT                    Printed 2026-11-25",
      "SKU     Product           Qty",
      "A-1001  Bottle 750 ml     120",
      "A-1002  Mug                45",
      "B-2001  Notebook A5       300",
      "B-2002  Fountain pen",
    ].join("\n");
    const layout = detectLayout(report);
    expect(layout).toEqual({ kind: "fixed", starts: [0, 8, 26], skip: 1 });
    expect(parseText(report, layout, trim)).toEqual([
      ["SKU", "Product", "Qty"],
      ["A-1001", "Bottle 750 ml", "120"],
      ["A-1002", "Mug", "45"],
      ["B-2001", "Notebook A5", "300"],
      ["B-2002", "Fountain pen", ""],
    ]);
  });

  it("does not take a ragged text for fixed width", () => {
    expect(detectFixedWidth(["one", "two words here"])).toBeNull();
  });
});

describe("parseText", () => {
  it("reads a fixed-width report without its rule line", () => {
    const report =
      "Name        Age  City\n----------  ---  ------\nAna García   34  Madrid\nLiam         28  ";
    expect(parseText(report, detectLayout(report), trim)).toEqual([
      ["Name", "Age", "City"],
      ["Ana García", "34", "Madrid"],
      ["Liam", "28", ""],
    ]);
  });

  it("reads bordered pipe tables (MySQL, psql, Markdown-like)", () => {
    const table =
      "+----+------+\n| id | name |\n+----+------+\n|  1 | Ana  |\n|  2 |      |\n+----+------+";
    expect(parseText(table, detectLayout(table), trim)).toEqual([
      ["id", "name"],
      ["1", "Ana"],
      ["2", ""],
    ]);
  });

  it("keeps quoted delimiters and line breaks in delimited text", () => {
    const text = 'name\tnote\nAna\t"tab\there"\nLiam\t"two\nlines"';
    expect(parseText(text, { kind: "delimited", delimiter: "\t" }, trim)).toEqual([
      ["name", "note"],
      ["Ana", "tab\there"],
      ["Liam", "two\nlines"],
    ]);
  });

  it("splits on runs of spaces, any whitespace, or keeps one value per line", () => {
    expect(parseText("Ana  34  Madrid\nLiam  28  New York", { kind: "spaces" }, trim)).toEqual([
      ["Ana", "34", "Madrid"],
      ["Liam", "28", "New York"],
    ]);
    expect(parseText("a b  c\n\nd e f", { kind: "whitespace" }, trim)).toEqual([
      ["a", "b", "c"],
      ["d", "e", "f"],
    ]);
    expect(parseText(" x \ny", { kind: "lines" }, { trim: false })).toEqual([[" x "], ["y"]]);
  });

  it("pads ragged rows", () => {
    expect(rectangle([["a", "b"], ["c"]])).toEqual([
      ["a", "b"],
      ["c", ""],
    ]);
  });

  it("knows table rule lines", () => {
    expect(isRuleLine("+----+------+")).toBe(true);
    expect(isRuleLine("----  ---")).toBe(true);
    expect(isRuleLine("| :--- | ---: |")).toBe(true);
    expect(isRuleLine("- item")).toBe(false);
  });
});

describe("rowsToText", () => {
  const rows = [
    ["name", "age", "city"],
    ["Ana García", "34", "Madrid"],
    ["Liam", "28", "New\nYork"],
  ];

  it("writes tab-delimited and custom-separated text", () => {
    expect(rowsToText(rows, { format: "tab", separator: "", underlineHeader: false })).toBe(
      "name\tage\tcity\r\nAna García\t34\tMadrid\r\nLiam\t28\tNew York",
    );
    expect(rowsToText(rows, { format: "custom", separator: " ; ", underlineHeader: false })).toBe(
      "name ; age ; city\r\nAna García ; 34 ; Madrid\r\nLiam ; 28 ; New York",
    );
  });

  it("aligns fixed-width columns and reads them back", () => {
    const text = rowsToText(rows, { format: "fixed", separator: "", underlineHeader: true });
    expect(text.split("\r\n")).toEqual([
      "name        age  city",
      "----------  ---  --------",
      "Ana García  34   Madrid",
      "Liam        28   New York",
    ]);
    expect(parseText(text, detectLayout(text), trim)).toEqual([
      ["name", "age", "city"],
      ["Ana García", "34", "Madrid"],
      ["Liam", "28", "New York"],
    ]);
  });

  it("draws a pipe table", () => {
    expect(
      rowsToText(
        [
          ["a", "bb"],
          ["1", ""],
        ],
        { format: "pipe", separator: "", underlineHeader: false },
      ),
    ).toBe("| a   | bb  |\r\n|-----|-----|\r\n| 1   |     |");
  });
});

describe("sample report", () => {
  it("reads public/samples/report.txt", () => {
    const text = readFileSync("public/samples/report.txt", "utf8");
    const layout = detectLayout(text);
    expect(layout.kind).toBe("fixed");
    const rows = parseText(text, layout, { trim: true });
    expect(rows[0]).toEqual(["SKU", "Product", "Warehouse", "Qty", "Unit price"]);
    expect(rows[2]).toEqual(["A-1002", "Café crème mug", "Lyon", "45", "9.50"]);
    expect(rows[4]).toEqual(["B-2002", "Fountain pen", "", "0", "24.00"]);
    expect(rows).toHaveLength(6);
  });
});
