import Papa from "papaparse";

/** How tabs and line breaks inside a value are written to TSV, which has no standard for them. */
export type TsvSpecialChars = "quote" | "space" | "escape";

const ESCAPES: Record<string, string> = { "\t": "\\t", "\n": "\\n", "\r": "\\r", "\\": "\\\\" };

/** Database-style escaping (PostgreSQL COPY, MySQL SELECT ... INTO OUTFILE). */
export function escapeTsvValue(value: string): string {
  return value.replace(/[\t\n\r\\]/g, (char) => ESCAPES[char]!);
}

export function unescapeTsvValue(value: string): string {
  return value.replace(/\\([tnr\\])/g, (_, char: string) =>
    char === "t" ? "\t" : char === "n" ? "\n" : char === "r" ? "\r" : "\\",
  );
}

/** Writes rows as TSV lines (without a final line break). */
export function rowsToTsv(rows: string[][], special: TsvSpecialChars): string {
  if (special === "quote") return Papa.unparse(rows, { delimiter: "\t", newline: "\r\n" });
  const clean =
    special === "escape" ? escapeTsvValue : (value: string) => value.replace(/[\t\r\n]+/g, " ");
  return rows.map((row) => row.map(clean).join("\t")).join("\r\n");
}
