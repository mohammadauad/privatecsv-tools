/// <reference lib="webworker" />
import { errorMessage } from "@/lib/format";
import {
  isValidXmlName,
  rowToXml,
  toXmlNames,
  xmlFooter,
  xmlHeader,
  type XmlWriterOptions,
} from "@/lib/xml/csv-to-xml";
import { streamCsv } from "./stream-csv";

export interface CsvToXmlRequest extends XmlWriterOptions {
  file: File;
  hasHeader: boolean;
}

export type CsvToXmlResponse =
  | { type: "progress"; fraction: number }
  | { type: "done"; blob: Blob; rowCount: number; elementNames: string[] }
  | { type: "error"; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: CsvToXmlResponse): void {
  ctx.postMessage(message);
}

async function convert({ file, hasHeader, rootName, rowName }: CsvToXmlRequest): Promise<void> {
  for (const name of [rootName, rowName]) {
    if (!isValidXmlName(name)) throw new Error(`"${name}" is not a valid XML element name.`);
  }
  const options = { rootName, rowName };

  // Rows longer than the header get extra generated element names instead of losing cells.
  let headers: string[] = [];
  let names: string[] = [];
  const namesFor = (width: number) => {
    if (width > names.length) {
      headers = [...headers, ...new Array<string>(width - headers.length).fill("")];
      names = toXmlNames(headers);
    }
    return names;
  };

  const parts: Blob[] = [new Blob([xmlHeader(options)])];
  let rowCount = 0;
  let headerPending = hasHeader;

  await streamCsv(file, (chunk) => {
    let rows = chunk.data;
    if (headerPending && rows.length > 0) {
      headers = rows[0]!;
      names = toXmlNames(headers);
      rows = rows.slice(1);
      headerPending = false;
    }
    let xml = "";
    for (const row of rows) xml += rowToXml(namesFor(row.length), row, options);
    if (xml) parts.push(new Blob([xml]));
    rowCount += rows.length;
    post({
      type: "progress",
      fraction: file.size > 0 ? Math.min(chunk.meta.cursor / file.size, 1) : 1,
    });
  });

  parts.push(new Blob([xmlFooter(options)]));
  post({
    type: "done",
    blob: new Blob(parts, { type: "application/xml;charset=utf-8" }),
    rowCount,
    elementNames: names,
  });
}

ctx.onmessage = (event: MessageEvent<CsvToXmlRequest>) => {
  convert(event.data).catch((error: unknown) =>
    post({ type: "error", message: errorMessage(error) }),
  );
};
