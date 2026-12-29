/// <reference lib="webworker" />
import { scalarToText, toJsonValue } from "@/lib/excel/cells";
import { errorMessage } from "@/lib/format";
import {
  isValidXmlName,
  rowToXml,
  toXmlNames,
  xmlFooter,
  xmlHeader,
  type XmlWriterOptions,
} from "@/lib/xml/csv-to-xml";
import type { SheetRequest, SheetResponse } from "./protocol";
import { listSheets, readSheetRows } from "./workbook";

export interface ExcelToXmlOptions extends XmlWriterOptions {
  hasHeader: boolean;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;

async function handle(request: SheetRequest<ExcelToXmlOptions>): Promise<SheetResponse> {
  if (request.type === "inspect") {
    return { type: "sheets", names: await listSheets(request.file) };
  }

  const { file, sheet, hasHeader, rootName, rowName } = request;
  for (const name of [rootName, rowName]) {
    if (!isValidXmlName(name)) throw new Error(`"${name}" is not a valid XML element name.`);
  }
  const options = { rootName, rowName };

  const { rows: cells, notes } = await readSheetRows(file, sheet);
  const rows = cells.map((row) => row.map((cell) => scalarToText(toJsonValue(cell))));
  const width = rows[0]?.length ?? 0;
  const names = toXmlNames(hasHeader ? (rows[0] ?? []) : new Array<string>(width).fill(""));
  const records = hasHeader ? rows.slice(1) : rows;

  const parts: string[] = [xmlHeader(options)];
  for (const row of records) parts.push(rowToXml(names, row, options));
  parts.push(xmlFooter(options));

  return {
    type: "done",
    blob: new Blob(parts, { type: "application/xml;charset=utf-8" }),
    rowCount: records.length,
    columns: names,
    notes,
  };
}

ctx.onmessage = (event: MessageEvent<SheetRequest<ExcelToXmlOptions>>) => {
  handle(event.data)
    .then((message) => ctx.postMessage(message))
    .catch((error: unknown) => ctx.postMessage({ type: "error", message: errorMessage(error) }));
};
