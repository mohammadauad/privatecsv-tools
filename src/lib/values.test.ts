import { describe, expect, it } from "vitest";
import { inferValue } from "./values";

describe("inferValue", () => {
  it("converts plain numbers and booleans", () => {
    expect(inferValue("42")).toBe(42);
    expect(inferValue("-3.5")).toBe(-3.5);
    expect(inferValue("0")).toBe(0);
    expect(inferValue("0.000123")).toBe(0.000123);
    expect(inferValue("123456789012345")).toBe(123456789012345);
    expect(inferValue("TRUE")).toBe(true);
    expect(inferValue("false")).toBe(false);
  });

  it("keeps anything that could lose information as text", () => {
    for (const text of [
      "00123",
      "1234567890123456",
      "1e5",
      "1,5",
      "1 000",
      " 42",
      "42 ",
      "+1",
      ".5",
      "5.",
      "2024-01-15",
      "",
      "yes",
    ]) {
      expect(inferValue(text)).toBe(text);
    }
  });
});
