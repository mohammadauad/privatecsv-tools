import { parseAllDocuments, stringify } from "yaml";
import { parseJson, stringifyJson, type Indent } from "./tools";

export class YamlSyntaxError extends Error {
  constructor(
    message: string,
    readonly line: number | null,
  ) {
    super(message);
    this.name = "YamlSyntaxError";
  }
}

export interface YamlToJsonResult {
  text: string;
  documents: number;
}

/**
 * Converts YAML to JSON. Several documents (separated by ---) become a JSON array. Anchors and
 * aliases are resolved; dates stay strings, as YAML 1.2 (the default) defines them.
 */
export function yamlToJson(text: string, indent: Indent | null = 2): YamlToJsonResult {
  const source = text.replace(/^﻿/, "");
  if (source.trim() === "") throw new YamlSyntaxError("The YAML is empty.", null);
  const docs = parseAllDocuments(source, { prettyErrors: true, uniqueKeys: true });
  const list = Array.isArray(docs) ? docs : [docs];
  const values: unknown[] = [];
  for (const doc of list) {
    const error = doc.errors[0];
    if (error) {
      const line = error.linePos?.[0]?.line ?? null;
      const message = error.message.split("\n")[0]!.replace(/ at line \d+, column \d+:?$/, "");
      throw new YamlSyntaxError(
        `Invalid YAML: ${message}${line !== null ? ` (line ${line})` : ""}.`,
        line,
      );
    }
    values.push(doc.toJS({ maxAliasCount: 10_000 }));
  }
  const nonEmpty = values.filter((value, i) => value !== null || list[i]!.contents !== null);
  const value = nonEmpty.length === 1 ? nonEmpty[0] : nonEmpty;
  return {
    text: stringifyJson(value ?? null, { indent, sortKeys: false }),
    documents: nonEmpty.length,
  };
}

export interface JsonToYamlOptions {
  indent: 2 | 4;
  /** Write each item of a top-level array as its own YAML document. */
  splitDocuments: boolean;
}

/** Converts JSON to YAML 1.2. Strings that YAML would read as numbers or booleans are quoted. */
export function jsonToYaml(text: string, options: JsonToYamlOptions): string {
  const value = parseJson(text, false);
  // YAML 1.1 rules for output: yes, on, 0755 are quoted, so older parsers (PyYAML) read strings too.
  const write = (v: unknown) =>
    stringify(v, { indent: options.indent, lineWidth: 0, version: "1.1" });
  if (options.splitDocuments && Array.isArray(value)) {
    return value.map((item) => `---\n${write(item)}`).join("");
  }
  return write(value);
}
