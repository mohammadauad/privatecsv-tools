/**
 * A column of values (one per line, as copied from Excel or Google Sheets) <-> a delimited list
 * ("a, b, c"), with quoting, deduplication, sorting and wrapping for SQL IN (...) or JSON arrays.
 */

export interface CleanOptions {
  /** Remove spaces around each value. */
  trim: boolean;
  /** Drop empty values. */
  skipEmpty: boolean;
  /** Keep only the first occurrence of each value. */
  unique: boolean;
  /** Compare values without case for `unique`. */
  ignoreCase: boolean;
  sort: "none" | "asc" | "desc";
}

export interface ListOptions extends CleanOptions {
  /** Text placed between values, e.g. ", ". */
  separator: string;
  quote: "none" | "single" | "double";
  wrap: "none" | "parentheses" | "brackets";
  /** Values per line; 0 keeps everything on one line. */
  perLine: number;
}

export interface ListResult {
  text: string;
  /** Values in the input before cleaning. */
  read: number;
  /** Values in the output. */
  written: number;
  duplicates: number;
}

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Trims, drops empties and duplicates, sorts. */
export function cleanValues(
  values: string[],
  options: CleanOptions,
): Omit<ListResult, "text"> & {
  values: string[];
} {
  let out = options.trim ? values.map((value) => value.trim()) : values;
  if (options.skipEmpty) out = out.filter((value) => value.trim() !== "");
  let duplicates = 0;
  if (options.unique) {
    const seen = new Set<string>();
    out = out.filter((value) => {
      const key = options.ignoreCase ? value.toLocaleLowerCase() : value;
      if (seen.has(key)) {
        duplicates++;
        return false;
      }
      seen.add(key);
      return true;
    });
  }
  if (options.sort !== "none") {
    out = [...out].sort(collator.compare);
    if (options.sort === "desc") out.reverse();
  }
  return { values: out, read: values.length, written: out.length, duplicates };
}

function quoteValue(value: string, quote: ListOptions["quote"]): string {
  if (quote === "single") return `'${value.replace(/'/g, "''")}'`;
  if (quote === "double") return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  return value;
}

/** Lines of a pasted column. A trailing line break (as Excel adds) does not make a value. */
export function splitLines(text: string): string[] {
  if (text === "") return [];
  const lines = text.split(/\r\n|\r|\n/);
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

/** One value per line -> "a, b, c". */
export function columnToList(text: string, options: ListOptions): ListResult {
  const { values, ...counts } = cleanValues(splitLines(text), options);
  const items = values.map((value) => quoteValue(value, options.quote));
  let body: string;
  if (options.perLine > 0) {
    const lines: string[] = [];
    for (let i = 0; i < items.length; i += options.perLine)
      lines.push(items.slice(i, i + options.perLine).join(options.separator));
    body = lines.join(options.separator.trimEnd() + "\n");
  } else {
    body = items.join(options.separator);
  }
  const text2 =
    options.wrap === "parentheses" ? `(${body})` : options.wrap === "brackets" ? `[${body}]` : body;
  return { text: items.length ? text2 : "", ...counts };
}

export interface ColumnOptions extends CleanOptions {
  /** "auto" picks the most frequent of comma, semicolon, tab, pipe and line break. */
  separator: "auto" | "," | ";" | "\t" | "|" | " " | "\n";
  /** Remove quotes around values and brackets around the list. */
  unquote: boolean;
}

/** Separator of a pasted list: the most frequent candidate outside quotes. */
export function detectSeparator(text: string): Exclude<ColumnOptions["separator"], "auto"> {
  const counts = new Map<string, number>([
    [",", 0],
    [";", 0],
    ["\t", 0],
    ["|", 0],
    ["\n", 0],
  ]);
  let quote: string | null = null;
  // A quote only opens at the start of a value: the apostrophe in O'Brien is just a letter.
  let atValueStart = true;
  for (const char of text) {
    if (quote) {
      if (char === quote) quote = null;
    } else if ((char === '"' || char === "'") && atValueStart) quote = char;
    else if (counts.has(char)) {
      counts.set(char, counts.get(char)! + 1);
      atValueStart = true;
      continue;
    }
    if (!/[\s[(]/.test(char)) atValueStart = false;
  }
  let best: Exclude<ColumnOptions["separator"], "auto"> = ",";
  let max = 0;
  for (const [char, count] of counts) {
    if (count > max) {
      max = count;
      best = char as typeof best;
    }
  }
  return max === 0 && /\S\s+\S/.test(text.trim()) ? " " : best;
}

/** Splits on the separator, respecting '...' and "..." quoting. */
function splitList(text: string, separator: string, unquote: boolean): string[] {
  const values: string[] = [];
  let current = "";
  let quote: string | null = null;
  const chars = [...text];
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i]!;
    if (quote) {
      if (char === quote && chars[i + 1] === quote) {
        current += unquote ? char : char + char;
        i++;
      } else if (char === quote) {
        quote = null;
        if (!unquote) current += char;
      } else current += char;
    } else if ((char === '"' || char === "'") && current.trim() === "") {
      quote = char;
      current = unquote ? "" : current + char;
    } else if (
      separator === " " ? /\s/.test(char) : separator === "\n" ? char === "\n" : char === separator
    ) {
      values.push(current);
      current = "";
    } else if (separator === "\n" && char === "\r") {
      // part of a CRLF line break
    } else current += char;
  }
  values.push(current);
  return values;
}

/** "a, b, c" -> one value per line. */
export function listToColumn(
  text: string,
  options: ColumnOptions,
): ListResult & { separator: string } {
  let input = text.trim();
  if (options.unquote && /^[([].*[)\]]$/s.test(input)) input = input.slice(1, -1);
  const separator = options.separator === "auto" ? detectSeparator(input) : options.separator;
  const raw = input === "" ? [] : splitList(input, separator, options.unquote);
  // Line breaks after separators ("a,\nb,\nc") are only layout.
  const values =
    separator === "\n" ? raw : raw.map((value) => value.replace(/^[\r\n]+|[\r\n]+$/g, ""));
  const { values: out, ...counts } = cleanValues(values, options);
  return { text: out.join("\n"), separator, ...counts };
}
