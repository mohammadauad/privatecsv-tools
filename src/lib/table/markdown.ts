import { headerAndBody, isNumericColumn, rectangular, type ParsedTable } from "./common";

export interface MarkdownOptions {
  hasHeader: boolean;
  /** "auto" right-aligns numeric columns; "none" leaves alignment to the renderer. */
  align: "none" | "auto";
  /** Pad cells so the columns line up in plain text. */
  pretty: boolean;
}

/** Makes a value safe inside a GitHub-flavored Markdown table cell. */
export function escapeMarkdownCell(value: string): string {
  return value
    .trim()
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .replace(/\r\n|\r|\n/g, "<br>");
}

/** Display width, counting characters rather than UTF-16 code units. */
function width(text: string): number {
  return [...text].length;
}

export function toMarkdown(rows: string[][], options: MarkdownOptions): string {
  const { header, body } = headerAndBody(rows, options.hasHeader);
  if (header.length === 0) return "";
  const cells = [header, ...body].map((row) => row.map(escapeMarkdownCell));
  const right = header.map((_, i) => options.align === "auto" && isNumericColumn(body, i));
  const widths = header.map((_, i) =>
    options.pretty ? Math.max(3, ...cells.map((row) => width(row[i]!))) : 3,
  );

  const pad = (text: string, i: number) => {
    if (!options.pretty) return text;
    const fill = " ".repeat(widths[i]! - width(text));
    return right[i] ? fill + text : text + fill;
  };
  const line = (row: string[]) => `| ${row.map(pad).join(" | ")} |`;
  const separator = `| ${widths
    .map((w, i) => (right[i] ? `${"-".repeat(Math.max(w - 1, 2))}:` : "-".repeat(w)))
    .join(" | ")} |`;
  return [line(cells[0]!), separator, ...cells.slice(1).map(line)].join("\n") + "\n";
}

// ---------------------------------------------------------------------------------------------

const SEPARATOR = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

/** Splits a table line on pipes that are not escaped with a backslash. */
function splitRow(line: string): string[] {
  let text = line.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|") && !text.endsWith("\\|")) text = text.slice(0, -1);
  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (char === "\\" && text[i + 1] === "|") {
      current += "|";
      i++;
    } else if (char === "|") {
      cells.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** Turns inline Markdown into plain text: emphasis, code, links, images, line breaks, entities. */
export function stripInlineMarkdown(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, "$2")
    .replace(/(^|[^\w*])\*(?=\S)(.+?)(?<=\S)\*(?!\w)/g, "$1$2")
    .replace(/(^|[^\w])_(?=\S)(.+?)(?<=\S)_(?!\w)/g, "$1$2")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
      if (entity.startsWith("#x") || entity.startsWith("#X"))
        return String.fromCodePoint(parseInt(entity.slice(2), 16));
      if (entity.startsWith("#")) return String.fromCodePoint(parseInt(entity.slice(1), 10));
      return ENTITIES[entity.toLowerCase()] ?? match;
    })
    .replace(/\\([\\`*_{}[\]()#+\-.!])/g, "$1");
}

/** Finds every GitHub-flavored Markdown table in a document. */
export function parseMarkdownTables(text: string, stripFormatting: boolean): ParsedTable[] {
  const lines = text.replace(/^﻿/, "").split(/\r\n|\r|\n/);
  const tables: ParsedTable[] = [];
  for (let i = 0; i + 1 < lines.length; i++) {
    const head = lines[i]!;
    if (!head.includes("|") || !SEPARATOR.test(lines[i + 1]!) || !lines[i + 1]!.includes("-"))
      continue;
    const headerCells = splitRow(head);
    const separatorCells = splitRow(lines[i + 1]!);
    if (headerCells.length !== separatorCells.length) continue;

    const rows = [headerCells];
    let j = i + 2;
    for (; j < lines.length; j++) {
      const line = lines[j]!;
      if (line.trim() === "" || !line.includes("|")) break;
      rows.push(splitRow(line));
    }
    const clean = rows.map((row) =>
      row
        .slice(0, headerCells.length)
        .map((cell) => (stripFormatting ? stripInlineMarkdown(cell) : cell)),
    );
    // A heading right above the table makes a better label than its line number.
    const heading = lines
      .slice(Math.max(0, i - 3), i)
      .reverse()
      .find((l) => /^#{1,6}\s/.test(l));
    tables.push({
      rows: rectangular(clean),
      label: `Table ${tables.length + 1}${heading ? `: ${heading.replace(/^#+\s*/, "")}` : ` (line ${i + 1})`}`,
    });
    i = j - 1;
  }
  return tables;
}
