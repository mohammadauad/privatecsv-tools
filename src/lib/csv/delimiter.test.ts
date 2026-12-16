import { describe, expect, it } from "vitest";
import { guessDelimiter } from "./delimiter";

describe("guessDelimiter", () => {
  it.each([
    ["a,b\n1,2\n", ","],
    ["a;b\r\n1;2\r\n3;4\r\n", ";"],
    ["a\tb\n1\t2\n\n\n", "\t"],
    ["a|b|c\n1|2|3", "|"],
  ])("detects the delimiter in %j", (sample, expected) => {
    expect(guessDelimiter(sample, false)).toBe(expected);
  });

  it("falls back to comma for single-column files", () => {
    expect(guessDelimiter("name\nAda\nGrace\n", false)).toBe(",");
  });

  it("ignores a partial last line in a truncated sample", () => {
    expect(guessDelimiter("a;b;c\n1;2;3\n4;5;6\n7;8,x,y,z,w", true)).toBe(";");
  });
});
