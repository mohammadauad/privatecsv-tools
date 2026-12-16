import type { IssueKind, ValidationReport } from "./validator";

export interface IssueHelp {
  title: string;
  cause: string;
  fix: string;
}

export const issueHelp: Record<IssueKind, IssueHelp> = {
  "field-count": {
    title: "Rows with the wrong number of fields",
    cause:
      "Usually a value that contains the delimiter but is not wrapped in double quotes, such as an address like Paris, France. A row with fewer fields may have been cut short or contain an unquoted line break.",
    fix: 'Wrap values that contain the delimiter, a quote or a line break in double quotes, and double any quote inside them (""). The extra or missing cells are highlighted below.',
  },
  quotes: {
    title: "Unclosed or misplaced quotes",
    cause:
      "A double quote opens a value but never closes it, so the following lines are read as part of that value.",
    fix: 'Close the quote, or write a quote that is part of the text as two quotes (""). Fix the first one reported: it often causes the errors after it.',
  },
  parse: {
    title: "Other parsing problems",
    cause: "The parser found something unexpected in the structure of the file.",
    fix: "Open the reported row in a text editor to see what is wrong around it.",
  },
  "blank-row": {
    title: "Empty rows",
    cause:
      "Blank lines in the middle of the file. Some importers stop at the first one; others create empty records.",
    fix: "Delete them. The “rows without errors” file below already leaves them out.",
  },
  encoding: {
    title: "Text that is not UTF-8",
    cause:
      "The file was saved in an older encoding, typically Windows-1252 by Excel's “CSV (Comma delimited)”, so accented letters cannot be read and show as �.",
    fix: "In Excel, use File > Save As and choose “CSV UTF-8 (Comma delimited)”. In Notepad, choose UTF-8 in the Encoding list when saving.",
  },
  "header-empty": {
    title: "Columns without a name",
    cause: "A header cell is empty, often a stray delimiter at the end of the header row.",
    fix: "Give the column a name, or delete it if it holds no data. Importers usually need every column named.",
  },
  "header-duplicate": {
    title: "Duplicate column names",
    cause: "Two columns have the same name (ignoring case and spaces).",
    fix: "Rename one of them. Most importers keep only one of the two, or reject the file.",
  },
  "header-spaces": {
    title: "Spaces around column names",
    cause: "A header has spaces before or after the name, so “ email” does not match “email”.",
    fix: "Remove the spaces so the column maps automatically during an import.",
  },
  bom: {
    title: "Byte order mark (BOM)",
    cause:
      "The file starts with an invisible UTF-8 byte order mark. It is valid, and Excel needs it to show accented letters.",
    fix: "Nothing to do in most cases. If an importer shows a strange first column name, save the file without a BOM.",
  },
  "no-data": {
    title: "No data rows",
    cause: "The file has a header but no rows below it, or is empty.",
    fix: "Check that you chose the right file and that the export finished.",
  },
};

/**
 * For a row with too many fields, the first cell (after the first) that starts with a space: in
 * "Paris, France" split at an unquoted comma, " France" is that cell. Null when there is none.
 */
export function likelySplitCell(cells: string[], expected: number): number | null {
  if (cells.length <= expected) return null;
  const index = cells.findIndex((cell, i) => i > 0 && /^\s+\S/.test(cell));
  return index === -1 ? null : index;
}

/**
 * A plain-language diagnosis when the problems point to one cause, e.g. almost every row has
 * the wrong width because the header is wrong. Null when nothing stands out.
 */
export function diagnose(report: ValidationReport): string | null {
  const wrongWidth = report.kindCounts["field-count"] ?? 0;
  if (report.dataRows >= 5 && wrongWidth / report.dataRows >= 0.8) {
    return report.header
      ? "Almost every row has a different number of fields than the header row. The header is probably missing or has extra columns, or the rows use another delimiter than the header."
      : "Almost every row has a different number of fields than the first row. The first row may be a title rather than data, or the file mixes delimiters.";
  }
  const encoding = report.kindCounts.encoding ?? 0;
  if (encoding > 0 && wrongWidth === 0 && (report.kindCounts.quotes ?? 0) === 0) {
    return "The structure is fine, but the file is not UTF-8. Re-save it as UTF-8 before importing it, or accented letters will be replaced.";
  }
  return null;
}
