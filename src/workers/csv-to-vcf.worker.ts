/// <reference lib="webworker" />
import { errorMessage, plural } from "@/lib/format";
import { rowToContact, type ColumnMapping } from "@/lib/vcard/csv";
import { serializeContact, type Contact } from "@/lib/vcard/vcard";
import type { ConvertRequest, ConvertResponse } from "./protocol";
import { streamCsv } from "./stream-csv";

export interface CsvToVcfOptions {
  mappings: ColumnMapping[];
  version: "3.0" | "4.0";
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: ConvertResponse): void {
  ctx.postMessage(message);
}

async function convert({
  file,
  mappings,
  version,
}: ConvertRequest<CsvToVcfOptions>): Promise<void> {
  const cards: string[] = [];
  let first = true;
  let skipped = 0;
  let sample: Contact | null = null;
  await streamCsv(file, (chunk) => {
    for (const row of chunk.data) {
      if (first) {
        first = false; // header row
        continue;
      }
      const contact = rowToContact(row, mappings);
      if (!contact) {
        skipped++;
        continue;
      }
      sample ??= contact;
      cards.push(serializeContact(contact, version));
    }
    post({
      type: "progress",
      fraction: file.size > 0 ? Math.min(chunk.meta.cursor / file.size, 1) : 1,
    });
  });
  if (cards.length === 0) {
    throw new Error(
      "No contact could be built. Map at least one column to a name, a company, an email or a phone.",
    );
  }
  const notes: string[] = [];
  if (skipped > 0) {
    notes.push(`${plural(skipped, "row")} without a name, company, email or phone skipped.`);
  }
  const used = new Set(mappings.filter((m) => m.field !== "ignore").map((m) => m.field));
  if (!used.has("given") && !used.has("family") && !used.has("fullName") && sample) {
    notes.push(
      "No column is mapped to a name, so contacts are named after their company, email or phone.",
    );
  }
  post({
    type: "done",
    blob: new Blob([cards.join("\r\n") + "\r\n"], { type: "text/vcard;charset=utf-8" }),
    rowCount: cards.length,
    columns: [],
    notes,
  });
}

ctx.onmessage = (event: MessageEvent<ConvertRequest<CsvToVcfOptions>>) => {
  convert(event.data).catch((error: unknown) =>
    post({ type: "error", message: errorMessage(error) }),
  );
};
