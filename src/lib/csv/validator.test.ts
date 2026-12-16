import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { CsvValidator } from "./validator";

function validate(text: string, hasHeader = true, maxIssues = 500) {
  const parsed = Papa.parse<string[]>(text, { skipEmptyLines: false });
  const validator = new CsvValidator(hasHeader, maxIssues);
  validator.push(parsed.data, parsed.errors);
  return validator.finish();
}

describe("CsvValidator", () => {
  it("reports no issues for a well-formed file", () => {
    const report = validate("id,name\r\n1,Ada\r\n2,Grace\r\n");
    expect(report.issues).toEqual([]);
    expect(report.dataRows).toBe(2);
    expect(report.columnCount).toBe(2);
  });

  it("flags rows with the wrong number of fields", () => {
    const report = validate("id,name\n1,Ada,extra\n2\n3,Linus");
    expect(report.issues).toEqual([
      {
        severity: "error",
        kind: "field-count",
        row: 2,
        message: "Row has 3 fields, expected 2.",
        cells: ["1", "Ada", "extra"],
        fieldCount: 3,
      },
      {
        severity: "error",
        kind: "field-count",
        row: 3,
        message: "Row has 1 field, expected 2.",
        cells: ["2"],
        fieldCount: 1,
      },
    ]);
    expect(report.header).toEqual(["id", "name"]);
    expect(report.kindCounts).toEqual({ "field-count": 2 });
  });

  it("reports empty rows in the middle but not at the end", () => {
    const report = validate("id\n1\n\n2\n\n\n");
    expect(report.issues).toEqual([
      { severity: "warning", kind: "blank-row", row: 3, message: "Empty row." },
    ]);
    expect(report.dataRows).toBe(2);
  });

  it("tells which rows are valid, invalid or the header", () => {
    const roles: string[] = [];
    const validator = new CsvValidator(true, 500, (row, n, role) => roles.push(`${n}:${role}`));
    const parsed = Papa.parse<string[]>('id,name\n1,Ada\n2\n\n3,"open\n', {
      skipEmptyLines: false,
    });
    validator.push(parsed.data, parsed.errors);
    expect(roles).toEqual(["1:header", "2:valid", "3:invalid", "5:invalid"]);
  });

  it("clips long values and wide rows for display but keeps the real field count", () => {
    const wide = Array.from({ length: 70 }, (_, i) => (i === 0 ? "x".repeat(300) : "v"));
    const report = validate(`a\n${wide.join(",")}\n`);
    const issue = report.issues[0]!;
    expect(issue.fieldCount).toBe(70);
    expect(issue.cells).toHaveLength(60);
    expect(issue.cells![0]).toHaveLength(121);
  });

  it("points header issues at their column", () => {
    const report = validate("id,,id\n1,2,3");
    expect(report.issues.map((i) => [i.kind, i.column])).toEqual([
      ["header-empty", 1],
      ["header-duplicate", 2],
    ]);
  });

  it("checks header names", () => {
    const report = validate("id,,Name, name \n1,2,3,4");
    const messages = report.issues.map((i) => i.message);
    expect(messages).toContain("Column 2 has an empty header name.");
    expect(messages).toContain('Column 4 header " name " has leading or trailing spaces.');
    expect(messages).toContain('Column 4 header "name" is a duplicate.');
  });

  it("reports unclosed quotes as errors", () => {
    const report = validate('id,note\n1,"unterminated\n2,ok');
    expect(report.counts.error).toBeGreaterThan(0);
    expect(report.issues.some((i) => i.severity === "error" && /quote/i.test(i.message))).toBe(
      true,
    );
  });

  it("warns about likely non-UTF-8 content", () => {
    const report = validate("name\nCaf\uFFFD\n");
    expect(report.counts.warning).toBe(1);
    expect(report.issues[0]?.message).toMatch(/not UTF-8/);
  });

  it("uses the first row as the reference width when there is no header", () => {
    const report = validate("1,2\n3,4,5", false);
    expect(report.dataRows).toBe(2);
    expect(report.issues).toHaveLength(1);
  });

  it("numbers rows continuously across chunks", () => {
    const validator = new CsvValidator(true);
    validator.push([
      ["a", "b"],
      ["1", "2"],
    ]);
    validator.push([["3"]]);
    expect(validator.finish().issues[0]?.row).toBe(3);
  });

  it("caps the listed issues but keeps counting", () => {
    const report = validate("a,b\n1\n2\n3\n4", true, 2);
    expect(report.issues).toHaveLength(2);
    expect(report.counts.error).toBe(4);
    expect(report.truncated).toBe(true);
  });

  it("warns when there are no data rows", () => {
    expect(validate("id,name\n").issues).toEqual([
      {
        severity: "warning",
        kind: "no-data",
        row: null,
        message: "The file contains no data rows.",
      },
    ]);
  });
});
