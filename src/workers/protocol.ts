/** Messages shared by the converters that use the generic convert tool UIs. */
export interface ConvertResult {
  blob: Blob;
  rowCount: number;
  columns: string[];
  /** Short remarks shown under the download, e.g. truncated cells. */
  notes: string[];
}

export type ConvertResponse =
  | { type: "progress"; fraction: number }
  | ({ type: "done" } & ConvertResult)
  | { type: "error"; message: string };

export type ConvertRequest<Options> = { file: File } & Options;

/** Spreadsheet converters first list the sheets, then convert the chosen one. */
export type SheetRequest<Options> =
  { type: "inspect"; file: File } | ({ type: "convert"; file: File; sheet: string } & Options);

export type SheetResponse = { type: "sheets"; names: string[] } | ConvertResponse;
