/** Rewrites parsed CSV rows with another delimiter, quoting style, line ending or character set. */

export type QuoteStyle = "minimal" | "all" | "nonNumeric" | "none";
export type AsciiMode = "keep" | "transliterate";

export interface CsvFormatOptions {
  delimiter: string;
  quote: QuoteStyle;
  quoteChar: '"' | "'";
  lineEnding: "\r\n" | "\n";
  trim: boolean;
  skipEmptyRows: boolean;
  ascii: AsciiMode;
}

export const defaultFormatOptions: CsvFormatOptions = {
  delimiter: ",",
  quote: "all",
  quoteChar: '"',
  lineEnding: "\r\n",
  trim: false,
  skipEmptyRows: true,
  ascii: "keep",
};

/** Letters that Unicode decomposition does not reduce to ASCII, and common typographic marks. */
const ASCII_MAP: Record<string, string> = {
  ß: "ss",
  ẞ: "SS",
  æ: "ae",
  Æ: "AE",
  œ: "oe",
  Œ: "OE",
  ø: "o",
  Ø: "O",
  đ: "d",
  Đ: "D",
  ð: "d",
  Ð: "D",
  þ: "th",
  Þ: "Th",
  ł: "l",
  Ł: "L",
  ı: "i",
  "‘": "'",
  "’": "'",
  "‚": "'",
  "‛": "'",
  "′": "'",
  "“": '"',
  "”": '"',
  "„": '"',
  "«": '"',
  "»": '"',
  "″": '"',
  "‐": "-",
  "‑": "-",
  "‒": "-",
  "–": "-",
  "—": "-",
  "−": "-",
  "…": "...",
  " ": " ",
  " ": " ",
  " ": " ",
  " ": " ",
  "×": "x",
  "·": ".",
  "•": "*",
  "€": "EUR",
  "£": "GBP",
  "¥": "JPY",
  "©": "(c)",
  "®": "(R)",
  "™": "TM",
  "°": " deg",
  "½": "1/2",
  "¼": "1/4",
  "¾": "3/4",
};

/**
 * Converts text to plain ASCII: accents are removed (é -> e), letters such as ß and æ are spelled
 * out, typographic quotes and dashes become ' " -, and other characters are dropped.
 * Returns the text and the number of characters that were changed or removed.
 */
export function toAscii(text: string): { text: string; changed: number } {
  if (!/[^\x00-\x7f]/.test(text)) return { text, changed: 0 };
  let out = "";
  let changed = 0;
  for (const char of text) {
    if (char.charCodeAt(0) < 128) {
      out += char;
      continue;
    }
    changed++;
    const mapped = ASCII_MAP[char];
    if (mapped !== undefined) {
      out += mapped;
      continue;
    }
    const base = char.normalize("NFD").replace(/[̀-ͯ]/g, "");
    out += /^[\x00-\x7f]+$/.test(base) ? base : "";
  }
  return { text: out, changed };
}

const NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;

export interface CsvFormatStats {
  rows: number;
  removedRows: number;
  /** Characters changed or removed by the ASCII option. */
  asciiChanges: number;
}

export class CsvFormatter {
  readonly stats: CsvFormatStats = { rows: 0, removedRows: 0, asciiChanges: 0 };
  private readonly doubled: string;
  private readonly needsQuotes: RegExp;

  constructor(private readonly options: CsvFormatOptions) {
    const q = options.quoteChar;
    this.doubled = q + q;
    const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    this.needsQuotes = new RegExp(`[${escape(q)}\\r\\n]|${escape(options.delimiter)}`);
  }

  private field(value: string): string {
    let text = this.options.trim ? value.trim() : value;
    if (this.options.ascii === "transliterate") {
      const result = toAscii(text);
      text = result.text;
      this.stats.asciiChanges += result.changed;
    }
    const q = this.options.quoteChar;
    const quoted = () => q + text.split(q).join(this.doubled) + q;
    switch (this.options.quote) {
      case "all":
        return quoted();
      case "nonNumeric":
        return text === "" || NUMBER.test(text) ? text : quoted();
      case "none":
        return text;
      default:
        return this.needsQuotes.test(text) ? quoted() : text;
    }
  }

  /** Formats rows; returns the text to append, each row ending with the line ending. */
  push(rows: readonly string[][]): string {
    let out = "";
    for (const row of rows) {
      const empty = row.every((cell) => (this.options.trim ? cell.trim() : cell) === "");
      if (this.options.skipEmptyRows && empty) {
        this.stats.removedRows++;
        continue;
      }
      out +=
        row.map((cell) => this.field(cell)).join(this.options.delimiter) + this.options.lineEnding;
      this.stats.rows++;
    }
    return out;
  }
}

export function formatCsvRows(rows: readonly string[][], options: CsvFormatOptions): string {
  return new CsvFormatter(options).push(rows);
}
