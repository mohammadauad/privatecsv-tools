/// <reference lib="webworker" />
import Papa from "papaparse";
import { UTF8_BOM } from "@/lib/csv/bom";
import { errorMessage } from "@/lib/format";
import { throttleProgress } from "./read-text";
import { planXmlTable, streamXmlRecords } from "./xml-table";

export interface XmlToCsvRequest {
  file: File;
  /** Element name of one row. Empty string means auto-detect. */
  recordTag: string;
  /** Start the output with a UTF-8 byte order mark for Excel. */
  bom: boolean;
}

export type XmlToCsvResponse =
  | { type: "progress"; fraction: number }
  | { type: "done"; blob: Blob; rowCount: number; columns: string[]; recordLabel: string }
  | { type: "error"; message: string };

const FLUSH_ROWS = 2000;

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: XmlToCsvResponse): void {
  ctx.postMessage(message);
}

async function convert({ file, recordTag, bom }: XmlToCsvRequest): Promise<void> {
  const progress = throttleProgress((fraction) => post({ type: "progress", fraction }));

  // Pass 1 finds the columns; pass 2 writes the rows now that every column is known.
  const { matcher, recordLabel, columns, rowCount } = await planXmlTable(
    file,
    recordTag,
    (fraction) => progress(fraction / 2),
  );

  const parts: Blob[] = [new Blob([(bom ? UTF8_BOM : "") + Papa.unparse([columns])])];
  let buffer: string[][] = [];
  const flush = () => {
    if (buffer.length === 0) return;
    parts.push(new Blob(["\r\n" + Papa.unparse(buffer)]));
    buffer = [];
  };
  await streamXmlRecords(
    file,
    matcher,
    (record) => {
      buffer.push(columns.map((column) => record.get(column) ?? ""));
      if (buffer.length >= FLUSH_ROWS) flush();
    },
    (fraction) => progress(0.5 + fraction / 2),
  );
  flush();

  post({
    type: "done",
    blob: new Blob(parts, { type: "text/csv;charset=utf-8" }),
    rowCount,
    columns,
    recordLabel,
  });
}

ctx.onmessage = (event: MessageEvent<XmlToCsvRequest>) => {
  convert(event.data).catch((error: unknown) =>
    post({ type: "error", message: `Could not convert this XML file: ${errorMessage(error)}` }),
  );
};
