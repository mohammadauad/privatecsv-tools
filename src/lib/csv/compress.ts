import { gzipSync, zipSync, type Zippable } from "fflate";
import Papa from "papaparse";
import { guessDelimiter } from "./delimiter";
import { formatCsvRows } from "./formatter";

export type ArchiveFormat = "zip" | "gzip";

export interface NamedBytes {
  name: string;
  bytes: Uint8Array;
}

/**
 * Makes a CSV as small as possible without changing any value: quotes only where needed,
 * LF line endings, no empty rows, no byte order mark.
 */
export function minifyCsv(text: string): string {
  const source = text.replace(/^﻿/, "");
  const delimiter = guessDelimiter(source.slice(0, 64 * 1024), source.length > 64 * 1024);
  const rows = Papa.parse<string[]>(source, { delimiter, skipEmptyLines: "greedy" }).data;
  return formatCsvRows(rows, {
    delimiter,
    quote: "minimal",
    quoteChar: '"',
    lineEnding: "\n",
    trim: false,
    skipEmptyRows: true,
    ascii: "keep",
  });
}

/** Unique names inside a ZIP: a second "data.csv" becomes "data (2).csv". */
function uniqueNames(files: readonly NamedBytes[]): string[] {
  const used = new Set<string>();
  return files.map(({ name }) => {
    let candidate = name;
    const dot = name.lastIndexOf(".");
    for (let n = 2; used.has(candidate.toLowerCase()); n++) {
      candidate = dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

/** ZIP (one or more files) or gzip (one file), at the highest compression level. */
export function compressFiles(files: readonly NamedBytes[], format: ArchiveFormat): Uint8Array {
  if (files.length === 0) throw new Error("No file to compress.");
  if (format === "gzip") {
    if (files.length > 1)
      throw new Error("GZIP holds a single file. Choose ZIP for several files.");
    return gzipSync(files[0]!.bytes, { level: 9, filename: files[0]!.name, mtime: 0 });
  }
  const names = uniqueNames(files);
  const entries: Zippable = {};
  files.forEach((file, i) => {
    entries[names[i]!] = [file.bytes, { level: 9 }];
  });
  return zipSync(entries, { mtime: new Date(2026, 0, 1) });
}

export function archiveName(files: readonly NamedBytes[], format: ArchiveFormat): string {
  if (format === "gzip") return `${files[0]!.name}.gz`;
  if (files.length === 1) return `${files[0]!.name.replace(/\.[^.]+$/, "") || "file"}.zip`;
  return "csv-files.zip";
}
