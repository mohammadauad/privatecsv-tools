/** Encodings a CSV file is read with. Labels are understood by TextDecoder and FileReader. */
export type CsvEncoding = "utf-8" | "utf-16le" | "utf-16be" | "windows-1252";

export const ENCODING_NAMES: Record<CsvEncoding, string> = {
  "utf-8": "UTF-8",
  "utf-16le": "UTF-16 LE",
  "utf-16be": "UTF-16 BE",
  "windows-1252": "Windows-1252",
};

/**
 * Guesses the encoding of a CSV file from its first bytes. A UTF-16 byte order mark wins; otherwise
 * the sample is UTF-8 when it decodes without error (plain ASCII included), and Windows-1252 (what
 * Excel's plain "CSV (Comma delimited)" writes on Western systems) when it does not.
 * `truncated` tells that the sample is cut from a larger file, so a multi-byte character split at
 * its end is not counted as an error.
 */
export function detectCsvEncoding(bytes: Uint8Array, truncated: boolean): CsvEncoding {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return "utf-16le";
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return "utf-16be";
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: truncated });
    return "utf-8";
  } catch {
    return "windows-1252";
  }
}

/** Decodes bytes with `encoding`, dropping a leading byte order mark. */
export function decodeCsv(bytes: Uint8Array, encoding: CsvEncoding, truncated = false): string {
  const text = new TextDecoder(encoding).decode(bytes, { stream: truncated });
  return text.startsWith("﻿") ? text.slice(1) : text;
}

/** Unicode text of bytes 0x80-0xFF in Windows-1252. */
const CP1252_HIGH = new TextDecoder("windows-1252").decode(
  Uint8Array.from({ length: 128 }, (_, i) => 0x80 + i),
);

/** Length of the valid UTF-8 sequence starting at `i`, or 0 when the bytes there are not one. */
function utf8SequenceLength(bytes: Uint8Array, i: number): number {
  const b = bytes[i]!;
  let length: number;
  let min = 0x80;
  let max = 0xbf;
  if (b >= 0xc2 && b <= 0xdf) length = 2;
  else if (b >= 0xe0 && b <= 0xef) {
    length = 3;
    if (b === 0xe0) min = 0xa0;
    if (b === 0xed) max = 0x9f;
  } else if (b >= 0xf0 && b <= 0xf4) {
    length = 4;
    if (b === 0xf0) min = 0x90;
    if (b === 0xf4) max = 0x8f;
  } else return 0;
  if (i + length > bytes.length) return 0;
  const second = bytes[i + 1]!;
  if (second < min || second > max) return 0;
  for (let k = 2; k < length; k += 1) {
    const c = bytes[i + k]!;
    if (c < 0x80 || c > 0xbf) return 0;
  }
  return length;
}

export type RepairEncoding = "utf-8" | "windows-1252" | "mixed";

/**
 * Decodes a whole file for the repaired copy. UTF-8 when every byte sequence is valid UTF-8,
 * Windows-1252 when there is no multi-byte UTF-8 at all, and otherwise "mixed": valid UTF-8
 * sequences are read as UTF-8 and the stray bytes as Windows-1252 (a file saved as UTF-8 with a
 * few lines pasted from an older Excel export), so no accented letter is lost.
 */
export function decodeForRepair(bytes: Uint8Array): { text: string; encoding: RepairEncoding } {
  const start = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  let invalid = 0;
  let multibyte = 0;
  for (let i = start; i < bytes.length;) {
    if (bytes[i]! < 0x80) {
      i += 1;
      continue;
    }
    const length = utf8SequenceLength(bytes, i);
    if (length === 0) {
      invalid += 1;
      i += 1;
    } else {
      multibyte += 1;
      i += length;
    }
  }
  const body = bytes.subarray(start);
  if (invalid === 0) return { text: new TextDecoder("utf-8").decode(body), encoding: "utf-8" };
  if (multibyte === 0) {
    return { text: new TextDecoder("windows-1252").decode(body), encoding: "windows-1252" };
  }
  const utf8 = new TextDecoder("utf-8");
  const parts: string[] = [];
  let runStart = 0;
  for (let i = 0; i < body.length;) {
    if (body[i]! < 0x80) {
      i += 1;
      continue;
    }
    const length = utf8SequenceLength(body, i);
    if (length > 0) {
      i += length;
      continue;
    }
    if (i > runStart) parts.push(utf8.decode(body.subarray(runStart, i)));
    parts.push(CP1252_HIGH[body[i]! - 0x80]!);
    i += 1;
    runStart = i;
  }
  if (runStart < body.length) parts.push(utf8.decode(body.subarray(runStart)));
  return { text: parts.join(""), encoding: "mixed" };
}
