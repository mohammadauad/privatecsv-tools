import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { diagnose, issueHelp, likelySplitCell } from "./issue-help";
import { CsvValidator, type IssueKind } from "./validator";

function report(text: string) {
  const parsed = Papa.parse<string[]>(text, { skipEmptyLines: false });
  const validator = new CsvValidator(true);
  validator.push(parsed.data, parsed.errors);
  return validator.finish();
}

describe("likelySplitCell", () => {
  it("finds the value cut at an unquoted comma", () => {
    expect(likelySplitCell(["1", "Paris", " France", "75001"], 3)).toBe(2);
  });

  it("ignores rows that are not too wide or have no such cell", () => {
    expect(likelySplitCell(["1", " a"], 2)).toBeNull();
    expect(likelySplitCell(["1", "a", "b"], 2)).toBeNull();
  });
});

describe("diagnose", () => {
  it("blames the header when almost every row has the wrong width", () => {
    expect(diagnose(report("a,b\n1,2,3\n4,5,6\n7,8,9\n1,2,3\n4,5,6\n"))).toMatch(/header/);
  });

  it("points at the encoding when it is the only problem", () => {
    expect(diagnose(report("a\nCaf\uFFFD\n"))).toMatch(/not UTF-8/);
  });

  it("stays quiet when the problems are isolated", () => {
    expect(diagnose(report("a,b\n1,2\n3,4,5\n6,7\n8,9\n1,2\n"))).toBeNull();
  });
});

describe("issueHelp", () => {
  it("explains every kind of issue", () => {
    const kinds: IssueKind[] = [
      "field-count",
      "quotes",
      "parse",
      "blank-row",
      "encoding",
      "header-empty",
      "header-duplicate",
      "header-spaces",
      "bom",
      "no-data",
    ];
    for (const kind of kinds) {
      expect(issueHelp[kind].title.length).toBeGreaterThan(5);
      expect(issueHelp[kind].fix.length).toBeGreaterThan(20);
    }
  });
});
