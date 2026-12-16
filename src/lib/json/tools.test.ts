import { describe, expect, it } from "vitest";
import {
  decodeEscapes,
  defaultDiffOptions,
  diffJson,
  diffRows,
  escapeJsonString,
  formatJson,
  JsonSyntaxError,
  keepsExactNumbers,
  parseJson,
  unescapeJsonString,
} from "./tools";

describe("formatJson", () => {
  it("pretty-prints, minifies and sorts keys", () => {
    const input = '{"b":1,"a":[1,2,{"c":null}]}';
    expect(formatJson(input, { indent: 2, sortKeys: false }).text).toBe(
      '{\n  "b": 1,\n  "a": [\n    1,\n    2,\n    {\n      "c": null\n    }\n  ]\n}',
    );
    expect(formatJson(' {\n "b": 1 } ', { indent: null, sortKeys: false }).text).toBe('{"b":1}');
    expect(formatJson(input, { indent: null, sortKeys: true }).text).toBe(
      '{"a":[1,2,{"c":null}],"b":1}',
    );
    expect(formatJson('{"a":1}', { indent: "tab", sortKeys: false }).text).toBe('{\n\t"a": 1\n}');
  });

  it("counts values and depth", () => {
    expect(formatJson('{"a":[1,{"b":true}]}', { indent: 2, sortKeys: false }).stats).toEqual({
      objects: 2,
      arrays: 1,
      values: 2,
      depth: 4,
    });
  });

  it("reports the line and column of a syntax error", () => {
    try {
      parseJson('{\n  "a": 1,\n  "b": 2,\n}');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(JsonSyntaxError);
      const e = error as JsonSyntaxError;
      expect(e.line).toBe(4);
      expect(e.message).toMatch(/^Invalid JSON: .+ \(line 4, column 1\)\.$/);
    }
    expect(() => parseJson("   ")).toThrow("The JSON is empty.");
  });

  it.runIf(keepsExactNumbers)("keeps long numbers exactly", () => {
    const input = '{"id":12345678901234567890,"price":1.10,"n":5}';
    expect(formatJson(input, { indent: null, sortKeys: false }).text).toBe(input);
  });
});

describe("escape and unescape", () => {
  it("escapes text into a JSON string", () => {
    const text = 'He said "hi"\nC:\\temp\té';
    expect(escapeJsonString(text, { quotes: false, asciiOnly: false })).toBe(
      'He said \\"hi\\"\\nC:\\\\temp\\té',
    );
    expect(escapeJsonString("é", { quotes: true, asciiOnly: true })).toBe('"\\u00e9"');
  });

  it("decodes escapes, including surrogate pairs", () => {
    expect(decodeEscapes('a\\"b\\\\c\\nd\\u00e9\\ud83d\\ude00\\x')).toEqual({
      text: 'a"b\\c\ndé\u{1F600}\\x',
      count: 6,
    });
  });

  it("unescapes a JSON string and pretty-prints it", () => {
    const input = '"{\\"name\\":\\"Ana\\",\\"tags\\":[\\"a\\"]}"';
    expect(unescapeJsonString(input, { repeat: false, prettyPrint: false })).toEqual({
      text: '{"name":"Ana","tags":["a"]}',
      levels: 1,
      isJson: true,
    });
    expect(unescapeJsonString(input, { repeat: false, prettyPrint: true }).text).toBe(
      '{\n  "name": "Ana",\n  "tags": [\n    "a"\n  ]\n}',
    );
  });

  it("removes several levels of escaping when asked", () => {
    const twice = JSON.stringify(JSON.stringify(JSON.stringify({ a: "x" })));
    expect(unescapeJsonString(twice, { repeat: true, prettyPrint: false })).toMatchObject({
      text: '{"a":"x"}',
      levels: 2,
    });
    expect(unescapeJsonString(twice, { repeat: false, prettyPrint: false }).text).toBe(
      '{\\"a\\":\\"x\\"}',
    );
  });
});

describe("diffJson", () => {
  const a = parseJson('{"id":1,"name":"Ana","tags":["a","b"],"address":{"city":"Madrid"},"x-y":1}');
  const b = parseJson(
    '{"id":"1","name":"Ana M.","tags":["a"],"address":{"city":"Madrid","zip":"28001"}}',
  );

  it("lists added, removed, changed and type changes with paths", () => {
    expect(diffJson(a, b)).toEqual([
      { path: "$.id", kind: "type", before: 1, after: "1" },
      { path: "$.name", kind: "changed", before: "Ana", after: "Ana M." },
      { path: "$.tags[1]", kind: "removed", before: "b" },
      { path: "$.address.zip", kind: "added", after: "28001" },
      { path: '$["x-y"]', kind: "removed", before: 1 },
    ]);
  });

  it("ignores key order, and array order when asked", () => {
    expect(diffJson(parseJson('{"a":1,"b":2}'), parseJson('{"b":2,"a":1}'))).toEqual([]);
    const x = parseJson("[1,2,3]");
    const y = parseJson("[3,1,2]");
    expect(diffJson(x, y)).toHaveLength(3);
    expect(diffJson(x, y, { ...defaultDiffOptions, ignoreArrayOrder: true })).toEqual([]);
    expect(
      diffJson(parseJson('[{"id":1},{"id":2}]'), parseJson('[{"id":2},{"id":1,"v":true}]'), {
        ...defaultDiffOptions,
        ignoreArrayOrder: true,
      }),
    ).toEqual([{ path: "$[1].v", kind: "added", after: true }]);
  });

  it("applies case, whitespace and loose type options", () => {
    const x = parseJson('{"a":"Ana ","n":1,"f":1.0}');
    const y = parseJson('{"a":"ana","n":"1","f":1}');
    expect(diffJson(x, y).map((d) => d.path)).toEqual(["$.a", "$.n"]);
    expect(
      diffJson(x, y, {
        ignoreArrayOrder: false,
        ignoreCase: true,
        ignoreWhitespace: true,
        looseTypes: true,
      }),
    ).toEqual([]);
  });

  it("writes a CSV report", () => {
    expect(diffRows(diffJson(a, b)).slice(0, 2)).toEqual([
      ["path", "change", "value_a", "value_b"],
      ["$.id", "type changed", "1", '"1"'],
    ]);
  });
});

describe("repeated unescaping", () => {
  it("stops at the first level that is valid JSON, keeping escapes inside its strings", () => {
    const once = JSON.stringify(JSON.stringify({ note: "Line 1\nLine 2" }));
    expect(unescapeJsonString(once, { repeat: true, prettyPrint: false })).toEqual({
      text: '{"note":"Line 1\\nLine 2"}',
      levels: 1,
      isJson: true,
    });
  });
});
