import { describe, expect, it } from "vitest";
import { columnCoverage, mapRow, planMerge, SOURCE_COLUMN } from "./merger";

describe("planMerge", () => {
  it("builds the union of columns in order of first appearance", () => {
    const plan = planMerge(
      [
        ["id", "name"],
        ["name", "email", "id"],
      ],
      false,
    );
    expect(plan.columns).toEqual(["id", "name", "email"]);
    expect(plan.mappings).toEqual([
      [0, 1],
      [1, 2, 0],
    ]);
  });

  it("matches names ignoring whitespace and a UTF-8 BOM", () => {
    const plan = planMerge(
      [
        ["\uFEFFid", " name "],
        ["id", "name"],
      ],
      false,
    );
    expect(plan.columns).toEqual(["id", "name"]);
    expect(plan.mappings[1]).toEqual([0, 1]);
  });

  it("keeps repeated column names as separate columns", () => {
    const plan = planMerge([["id", "id"], ["id"]], false);
    expect(plan.columns).toEqual(["id", "id"]);
    expect(plan.mappings).toEqual([[0, 1], [0]]);
  });

  it("appends the source column last", () => {
    const plan = planMerge([["a"], ["b"]], true);
    expect(plan.columns).toEqual(["a", "b", SOURCE_COLUMN]);
  });
});

describe("mapRow", () => {
  it("places values in merged order and fills gaps with empty strings", () => {
    expect(mapRow(["Ada", "ada@x.io", "1"], [1, 2, 0], 4, null)).toEqual([
      "1",
      "Ada",
      "ada@x.io",
      "",
    ]);
  });

  it("ignores extra cells beyond the header and writes the source name", () => {
    expect(mapRow(["1", "extra"], [0], 2, "a.csv")).toEqual(["1", "a.csv"]);
  });
});

describe("columnCoverage", () => {
  it("marks which file has each merged column", () => {
    const coverage = columnCoverage([
      ["id", "name"],
      ["name", "id", "email"],
    ]);
    expect(coverage.columns).toEqual(["id", "name", "email"]);
    expect(coverage.present).toEqual([
      [true, true],
      [true, true],
      [false, true],
    ]);
    expect(coverage.shared).toBe(2);
  });
});
