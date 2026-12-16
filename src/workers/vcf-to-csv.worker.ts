/// <reference lib="webworker" />
import Papa from "papaparse";
import { UTF8_BOM } from "@/lib/csv/bom";
import { decodeCsv, detectCsvEncoding } from "@/lib/csv/encoding";
import { errorMessage, plural } from "@/lib/format";
import { contactsToRows } from "@/lib/vcard/csv";
import { parseVcf } from "@/lib/vcard/vcard";
import type { ConvertRequest, ConvertResponse } from "./protocol";

export interface VcfToCsvOptions {
  /** Start the CSV with a UTF-8 byte order mark so Excel shows accented names correctly. */
  bom: boolean;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: ConvertResponse): void {
  ctx.postMessage(message);
}

async function convert({ file, bom }: ConvertRequest<VcfToCsvOptions>): Promise<void> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  post({ type: "progress", fraction: 0.3 });
  const { contacts, photos } = parseVcf(decodeCsv(bytes, detectCsvEncoding(bytes, false)));
  if (contacts.length === 0) {
    throw new Error(
      "No contact found. A vCard file contains blocks that start with BEGIN:VCARD and end with END:VCARD.",
    );
  }
  const rows = contactsToRows(contacts);
  const notes: string[] = [];
  if (photos > 0) {
    notes.push(`${plural(photos, "contact photo")} left out: a CSV file cannot hold images.`);
  }
  post({
    type: "done",
    blob: new Blob([(bom ? UTF8_BOM : "") + Papa.unparse(rows)], {
      type: "text/csv;charset=utf-8",
    }),
    rowCount: contacts.length,
    columns: rows[0]!,
    notes,
  });
}

ctx.onmessage = (event: MessageEvent<ConvertRequest<VcfToCsvOptions>>) => {
  convert(event.data).catch((error: unknown) =>
    post({ type: "error", message: errorMessage(error) }),
  );
};
