import { SaxesParser } from "saxes";
import { inferValue } from "@/lib/values";

export interface XmlToJsonOptions {
  /** Prefix of attribute keys, such as "@" (giving "@id") or "" (giving "id"). */
  attributePrefix: string;
  /** Key of the text of an element that also has attributes or children. */
  textKey: string;
  /** Plain numbers and true/false become JSON numbers and booleans. */
  detectTypes: boolean;
  /** Every child element becomes an array, even when it appears once. */
  alwaysArrays: boolean;
}

export const defaultXmlToJsonOptions: XmlToJsonOptions = {
  attributePrefix: "@",
  textKey: "#text",
  detectTypes: true,
  alwaysArrays: false,
};

interface Node {
  name: string;
  attributes: [string, string][];
  children: [string, unknown][];
  text: string;
}

export interface XmlToJsonResult {
  value: Record<string, unknown>;
  elements: number;
}

/**
 * Converts an XML document to JSON: each element becomes a key, attributes get a prefix, a
 * repeated element becomes an array, and an element with only text becomes that text.
 */
export function xmlToJson(
  xml: string,
  options: XmlToJsonOptions = defaultXmlToJsonOptions,
): XmlToJsonResult {
  const parser = new SaxesParser();
  const stack: Node[] = [];
  let root: [string, unknown] | null = null;
  let elements = 0;
  const scalar = (text: string): unknown => (options.detectTypes ? inferValue(text) : text);

  parser.on("opentag", (tag) => {
    elements++;
    stack.push({
      name: tag.name,
      attributes: Object.entries(tag.attributes as Record<string, string>),
      children: [],
      text: "",
    });
  });
  const addText = (text: string) => {
    const node = stack[stack.length - 1];
    if (node) node.text += text;
  };
  parser.on("text", addText);
  parser.on("cdata", addText);
  parser.on("closetag", () => {
    const node = stack.pop()!;
    const value = nodeValue(node, options, scalar);
    if (stack.length === 0) root = [node.name, value];
    else stack[stack.length - 1]!.children.push([node.name, value]);
  });
  parser.on("error", (error) => {
    throw error;
  });

  try {
    parser.write(xml.replace(/^﻿/, "")).close();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const where = /^(\d+):(\d+):\s*/.exec(message);
    const reason = message.replace(/^\d+:\d+:\s*/, "");
    throw new Error(
      `Invalid XML: ${reason}${where ? ` (line ${where[1]}, column ${where[2]})` : ""}.`,
    );
  }
  if (!root) throw new Error("No XML element found.");
  const [name, value] = root as [string, unknown];
  return { value: { [name]: value }, elements };
}

function nodeValue(
  node: Node,
  options: XmlToJsonOptions,
  scalar: (text: string) => unknown,
): unknown {
  const text = node.text.trim();
  if (node.attributes.length === 0 && node.children.length === 0) {
    return text === "" ? null : scalar(text);
  }
  const object: Record<string, unknown> = {};
  for (const [key, value] of node.attributes) {
    object[`${options.attributePrefix}${key}`] = scalar(value);
  }
  const counts = new Map<string, number>();
  for (const [key] of node.children) counts.set(key, (counts.get(key) ?? 0) + 1);
  for (const [key, value] of node.children) {
    if (options.alwaysArrays || counts.get(key)! > 1) {
      const list = (object[key] as unknown[] | undefined) ?? [];
      list.push(value);
      object[key] = list;
    } else {
      object[key] = value;
    }
  }
  if (text !== "") object[options.textKey] = scalar(text);
  return object;
}
